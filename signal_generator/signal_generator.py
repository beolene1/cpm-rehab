#!/usr/bin/env python3
"""
CPM sensor signal generator.

Pretends to be the ESP32 (AS5600 on the plate + BNO085 on the arm and torso)
and streams one JSON packet per sample over a WebSocket, so the React client
can be developed without the hardware.

Two channels on the same port:
    ws://HOST:PORT/          data stream, read-only, same format as the ESP32
    ws://HOST:PORT/control   test control panel (scenario_maker.html):
                             data + simulation info, and accepts commands

    python signal_generator.py        # opens the Scenario Maker in the browser

Standard library only (Python 3.8+). See README.md for the packet format.
"""

import argparse
import asyncio
import base64
import hashlib
import json
import math
import random
import struct
import sys
import time
import webbrowser
from pathlib import Path

PROTOCOL_VERSION = 1
EVENTS = ("normal", "arm_detach", "torso_comp", "sensor_fault")
STATUSES = {"plate": ("OK", "WEAK", "STRONG", "NA"), "arm": ("OK", "NA"), "torso": ("OK", "NA")}

# default timeline: (event, seconds), repeated
DEMO_TIMELINE = [
    ("normal", 30),
    ("arm_detach", 15),
    ("normal", 15),
    ("torso_comp", 15),
    ("normal", 15),
    ("sensor_fault", 10),
]

# live-tunable parameters: name -> (min, max)
PARAM_LIMITS = {
    "min_angle": (-30.0, 180.0),   # plate bottom, deg
    "max_angle": (-30.0, 180.0),   # plate top, deg
    "period": (2.0, 120.0),        # seconds per up-and-down cycle
    "rate": (1.0, 200.0),          # packets per second
    "detach": (0.0, 100.0),        # arm_detach: % of plate travel the arm loses
    "lean": (0.0, 45.0),           # torso_comp: max sideways lean, deg
    "lag": (0.0, 2.0),             # arm lag behind the plate, s
}

G = 9.80665
FADE_S = 3.0  # events fade in/out over this many seconds


def wrap180(a):
    return (a + 180.0) % 360.0 - 180.0


def log(*args):
    print(*args, file=sys.stderr, flush=True)


def load_panel():
    """scenario_maker.html: next to this script, or inside the PyInstaller bundle."""
    base = Path(getattr(sys, "_MEIPASS", Path(__file__).resolve().parent))
    try:
        return (base / "scenario_maker.html").read_bytes()
    except OSError:
        return b"<p>scenario_maker.html not found next to signal_generator.py</p>"


# ---------------------------------------------------------------- simulation

class Simulator:
    # Mounting offsets: what the sensors read before zeroing
    PLATE_RAW0 = 123.4  # AS5600 absolute reading with the plate at the bottom
    ARM0 = {"yaw": 35.0, "pitch": 5.0, "roll": -3.0}
    TORSO0 = {"yaw": 30.0, "pitch": 2.0, "roll": -1.0}

    def __init__(self):
        self.p = {"motor": True, "min_angle": 0.0, "max_angle": 90.0, "period": 12.0,
                  "rate": 50.0, "detach": 30.0, "lean": 12.0, "lag": 0.1}
        self.force = {"plate": None, "arm": None, "torso": None}
        self.rng = random.Random()
        self.t = 0.0
        self.phase = 0.0  # plate cycle position, in cycles
        self.levels = {"detach": 0.0, "lean": 0.0}
        self.seq = 0
        self.sim_info = {}
        self.set_timeline(DEMO_TIMELINE, loop=True)
        self.set_zero()

    # --- commands (from the control panel or CLI)

    def set_zero(self):
        c = self._clean(self.phase, self.t)
        self.zero = {"plate": c["plate_raw"], "arm": c["arm"], "torso": c["torso"]}

    def set_timeline(self, steps, loop):
        """steps: [(event, seconds or None=forever)]"""
        self.steps = list(steps)
        self.loop = loop
        self.timeline_t0 = self.t

    def set_params(self, params):
        new = dict(self.p)
        for k, v in params.items():
            if k == "motor":
                new[k] = bool(v)
            elif k in PARAM_LIMITS:
                lo, hi = PARAM_LIMITS[k]
                new[k] = min(hi, max(lo, float(v)))
            else:
                raise ValueError("unknown parameter %r" % k)
        if new["max_angle"] <= new["min_angle"]:
            raise ValueError("max_angle must be above min_angle")
        self.p = new

    def set_force(self, sensor, status):
        if sensor not in STATUSES or (status is not None and status not in STATUSES[sensor]):
            raise ValueError("bad force: %r %r" % (sensor, status))
        self.force[sensor] = status

    def state(self):
        return {
            "params": self.p,
            "force": self.force,
            "timeline": [{"event": e, "s": d} for e, d in self.steps],
            "loop": self.loop,
        }

    # --- model

    def _current(self):
        """Return (step index, event, seconds into step, seconds left or None)."""
        el = self.t - self.timeline_t0
        finite = all(d is not None for _, d in self.steps)
        total = sum(d for _, d in self.steps) if finite else 0
        if self.loop and finite and total > 0:
            el %= total
        for i, (ev, d) in enumerate(self.steps):
            if d is None or el < d:
                return i, ev, el, None if d is None else d - el
            el -= d
        return -1, "normal", el, None  # timeline finished

    def _plate(self, phase):
        lo, hi = self.p["min_angle"], self.p["max_angle"]
        return lo + (hi - lo) * (1 - math.cos(2 * math.pi * phase)) / 2

    def _clean(self, phase, t):
        """Noise-free absolute sensor values."""
        lo, span = self.p["min_angle"], self.p["max_angle"] - self.p["min_angle"]
        p = self._plate(phase)
        lift = (p - lo) / span

        # arm follows the plate with a small lag; a loose strap lets it fall behind
        gain = 0.97 * (1 - self.p["detach"] / 100.0 * self.levels["detach"])
        arm_elev = gain * (self._plate(phase - self.p["lag"] / self.p["period"]) - lo)

        # trunk compensation: patient leans sideways as the arm goes up
        lean = self.p["lean"] * lift * self.levels["lean"]

        arm = {
            "yaw": self.ARM0["yaw"] + 3.0 * math.sin(2 * math.pi * t / 20.0),
            "pitch": self.ARM0["pitch"] + arm_elev + 0.4 * lean,
            "roll": self.ARM0["roll"] + 4.0 * math.sin(2 * math.pi * phase + 0.5),
        }
        torso = {
            "yaw": self.TORSO0["yaw"] + 1.0 * math.sin(2 * math.pi * t / 11.0),
            "pitch": self.TORSO0["pitch"] + 0.8 * math.sin(2 * math.pi * t / 6.3) + 0.3 * lean,
            "roll": self.TORSO0["roll"] + lean,
        }
        return {"plate_raw": (self.PLATE_RAW0 + p) % 360.0, "arm": arm, "torso": torso}

    def _noisy(self, v, sd):
        return v + self.rng.gauss(0.0, sd)

    def _imu(self, now, before, dt, zero, status):
        if status != "OK":
            return {"status": status, "abs": None, "rel": None, "ang_vel": None, "accel": None}
        ab = {k: wrap180(self._noisy(now[k], 0.15)) for k in ("yaw", "pitch", "roll")}
        rel = {k: wrap180(ab[k] - zero[k]) for k in ab}
        ang_vel = {k: self._noisy(wrap180(now[k] - before[k]) / dt, 0.5) for k in ab}
        pr, rr = math.radians(now["pitch"]), math.radians(now["roll"])
        accel = {
            "x": self._noisy(-G * math.sin(pr), 0.05),
            "y": self._noisy(G * math.sin(rr) * math.cos(pr), 0.05),
            "z": self._noisy(G * math.cos(rr) * math.cos(pr), 0.05),
        }
        r = lambda d, n=2: {k: round(v, n) for k, v in d.items()}
        return {"status": "OK", "abs": r(ab), "rel": r(rel), "ang_vel": r(ang_vel), "accel": r(accel, 3)}

    def step(self, t):
        """Advance to time t (seconds since start) and return one data packet."""
        dt = max(0.0, t - self.t)
        self.t = t
        idx, ev, el, left = self._current()

        if self.p["motor"]:
            self.phase += dt / self.p["period"]
        for name, active in (("detach", ev == "arm_detach"), ("lean", ev == "torso_comp")):
            target = 1.0 if active else 0.0
            step = dt / FADE_S
            lv = self.levels[name]
            self.levels[name] = min(target, lv + step) if lv < target else max(target, lv - step)

        h = 0.01  # derivative step, s
        now = self._clean(self.phase, t)
        before = self._clean(self.phase - (h / self.p["period"] if self.p["motor"] else 0.0), t - h)

        status = {"plate": "OK", "arm": "OK", "torso": "OK"}
        if ev == "sensor_fault":
            cyc = el % 10.0
            if cyc < 4:
                status["plate"] = "WEAK"  # magnet too far
            elif cyc < 7:
                status["plate"] = "NA"    # no magnet / no I2C answer
            else:
                status["arm"] = "NA"      # arm IMU stopped sending
        for k, v in self.force.items():
            if v:
                status[k] = v

        if status["plate"] == "NA":
            plate = {"status": "NA", "deg": None, "raw_deg": None, "rate": None}
        else:
            sd = 0.1 if status["plate"] == "OK" else 1.5  # bad magnet distance: noisy
            raw = self._noisy(now["plate_raw"], sd) % 360.0
            plate = {
                "status": status["plate"],
                "deg": round(wrap180(raw - self.zero["plate"]), 2),
                "raw_deg": round(raw, 2),
                "rate": round(self._noisy(wrap180(now["plate_raw"] - before["plate_raw"]) / h, 0.3), 2),
            }

        pkt = {
            "v": PROTOCOL_VERSION,
            "seq": self.seq,
            "t_ms": int(t * 1000),
            "ts": int(time.time() * 1000),
            "plate": plate,
            "arm": self._imu(now["arm"], before["arm"], h, self.zero["arm"], status["arm"]),
            "torso": self._imu(now["torso"], before["torso"], h, self.zero["torso"], status["torso"]),
        }
        self.sim_info = {"event": ev, "step": idx, "left": None if left is None else round(left, 1)}
        self.seq += 1
        return pkt


# ---------------------------------------------------------------- websocket (RFC 6455, minimal)

WS_GUID = "258EAFA5-E914-47DA-95CA-C5AB0DC85B11"
MAX_BUFFER = 1 << 20  # drop clients that stop reading


def ws_frame(payload, opcode=0x1):
    n = len(payload)
    if n < 126:
        head = struct.pack("!BB", 0x80 | opcode, n)
    elif n < 1 << 16:
        head = struct.pack("!BBH", 0x80 | opcode, 126, n)
    else:
        head = struct.pack("!BBQ", 0x80 | opcode, 127, n)
    return head + payload


async def ws_read_frame(reader):
    b1, b2 = await reader.readexactly(2)
    opcode, n = b1 & 0x0F, b2 & 0x7F
    if n == 126:
        (n,) = struct.unpack("!H", await reader.readexactly(2))
    elif n == 127:
        (n,) = struct.unpack("!Q", await reader.readexactly(8))
    mask = await reader.readexactly(4) if b2 & 0x80 else None
    data = await reader.readexactly(n)
    if mask:
        data = bytes(b ^ mask[i % 4] for i, b in enumerate(data))
    return opcode, data


class Server:
    def __init__(self, sim):
        self.sim = sim
        self.data_clients = set()
        self.control_clients = set()

    async def handle(self, reader, writer):
        peer = writer.get_extra_info("peername")
        try:
            request = await reader.readuntil(b"\r\n\r\n")
        except (asyncio.IncompleteReadError, asyncio.LimitOverrunError, ConnectionError):
            writer.close()
            return
        lines = request.decode("latin-1").split("\r\n")
        parts = lines[0].split()
        path = parts[1].split("?")[0].rstrip("/") if len(parts) > 1 else ""
        headers = {}
        for line in lines[1:]:
            if ":" in line:
                k, v = line.split(":", 1)
                headers[k.strip().lower()] = v.strip()

        key = headers.get("sec-websocket-key")
        if headers.get("upgrade", "").lower() != "websocket" or not key:
            # plain HTTP: serve the control panel page
            if path in ("", "/scenario_maker.html"):
                status, ctype, body = "200 OK", "text/html; charset=utf-8", load_panel()
            else:
                status, ctype, body = "404 Not Found", "text/plain", b"Not found\n"
            writer.write(("HTTP/1.1 %s\r\nContent-Type: %s\r\nContent-Length: %d\r\n"
                          "Cache-Control: no-store\r\nConnection: close\r\n\r\n"
                          % (status, ctype, len(body))).encode() + body)
            await writer.drain()
            writer.close()
            return

        accept = base64.b64encode(hashlib.sha1((key + WS_GUID).encode()).digest()).decode()
        writer.write(("HTTP/1.1 101 Switching Protocols\r\nUpgrade: websocket\r\n"
                      "Connection: Upgrade\r\nSec-WebSocket-Accept: %s\r\n\r\n" % accept).encode())
        await writer.drain()

        control = path == "/control"
        group = self.control_clients if control else self.data_clients
        kind = "control" if control else "data"
        group.add(writer)
        log("%s client connected    %s" % (kind, peer))
        self.push_state()

        try:
            while True:
                opcode, data = await ws_read_frame(reader)
                if opcode == 0x8:  # close
                    writer.write(ws_frame(data[:2], 0x8))
                    break
                if opcode == 0x9:  # ping
                    writer.write(ws_frame(data, 0xA))
                elif opcode == 0x1:
                    if control:
                        self.command(writer, data)
                    else:
                        log("ignored message on read-only data stream from %s" % (peer,))
        except (asyncio.IncompleteReadError, ConnectionError):
            pass
        finally:
            group.discard(writer)
            writer.close()
            log("%s client disconnected %s" % (kind, peer))
            self.push_state()

    def command(self, writer, data):
        """Commands from the control panel, see README.md."""
        sim = self.sim
        try:
            msg = json.loads(data)
            cmd = msg.get("cmd")
            if cmd == "zero":
                sim.set_zero()
            elif cmd == "event":
                if msg.get("name") not in EVENTS:
                    raise ValueError("unknown event")
                sim.set_timeline([(msg["name"], None)], loop=False)
            elif cmd == "timeline":
                steps = [(s["event"], float(s["s"])) for s in msg["steps"]]
                if not steps or any(e not in EVENTS or d <= 0 for e, d in steps):
                    raise ValueError("timeline needs steps with a known event and seconds > 0")
                sim.set_timeline(steps, bool(msg.get("loop", True)))
            elif cmd == "params":
                sim.set_params(msg["params"])
            elif cmd == "force":
                sim.set_force(msg.get("sensor"), msg.get("status"))
            else:
                raise ValueError("unknown command %r" % cmd)
            log("command: %s" % json.dumps(msg))
            self.push_state()
        except (ValueError, KeyError, TypeError, AttributeError) as e:
            writer.write(ws_frame(json.dumps({"type": "error", "msg": str(e)}).encode()))

    def push_state(self):
        st = dict(self.sim.state(), type="state",
                  clients={"data": len(self.data_clients), "control": len(self.control_clients)})
        self._send(self.control_clients, json.dumps(st))

    def _send(self, group, text):
        frame = ws_frame(text.encode())
        for w in list(group):
            if w.transport.get_write_buffer_size() > MAX_BUFFER:
                log("dropping slow client")
                group.discard(w)
                w.close()
            else:
                w.write(frame)

    def broadcast(self, pkt):
        if self.data_clients:
            self._send(self.data_clients, json.dumps(pkt, separators=(",", ":")))
        if self.control_clients:
            full = dict(pkt, sim=self.sim.sim_info)
            self._send(self.control_clients, json.dumps(full, separators=(",", ":")))


# ---------------------------------------------------------------- main loop

async def run(args):
    sim = Simulator()
    server = Server(sim)
    srv = await asyncio.start_server(server.handle, args.host, args.port)  # noqa: F841 (keep ref)
    panel = "http://%s:%d/" % ("127.0.0.1" if args.host == "0.0.0.0" else args.host, args.port)
    log("website data stream: ws://%s:%d/" % (args.host, args.port))
    log("Scenario Maker:      %s" % panel)
    log("Ctrl+C to stop")
    if not args.no_browser:
        webbrowser.open(panel)

    loop = asyncio.get_running_loop()
    start = next_tick = loop.time()
    while True:
        server.broadcast(sim.step(loop.time() - start))
        next_tick += 1.0 / sim.p["rate"]  # rate can change live
        now = loop.time()
        if next_tick < now - 1.0:
            next_tick = now  # fell far behind: don't burst to catch up
        await asyncio.sleep(max(0.0, next_tick - now))


def main():
    ap = argparse.ArgumentParser(description="Simulated ESP32 CPM sensor stream (JSON over WebSocket).")
    ap.add_argument("--host", default="127.0.0.1", help="bind address (0.0.0.0 to allow other devices)")
    ap.add_argument("--port", type=int, default=8765)
    ap.add_argument("--no-browser", action="store_true", help="don't open the Scenario Maker on start")
    args = ap.parse_args()
    try:
        asyncio.run(run(args))
    except KeyboardInterrupt:
        log("stopped")


if __name__ == "__main__":
    main()
