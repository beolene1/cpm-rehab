# CPM Signal Generator — Guide

A stand-in for the ESP32. It produces live sensor data (AS5600 plate angle, and a BNO085 IMU on the arm and one on the torso), so the website can be developed and tested without the device.

```
                           ┌──► ws://127.0.0.1:8765/     website (read-only sensor data)
 cpm-signal-generator ─────┤
   (fake ESP32)            └──► http://127.0.0.1:8765/   Scenario Maker (test control panel)
```

The website receives exactly what the real ESP32 will send. It can't see or change what the tester is simulating. That is all done in the Scenario Maker.

| File | What it is |
|---|---|
| `signal_generator.py` | The generator. Needs Python 3.8+ and nothing to install. |
| `scenario_maker.html` | Control panel page. The generator serves it; you don't open it yourself. |
| `build.py` | Builds the standalone executable |

---

## 1. Start it

**Executable:** double-click `cpm-signal-generator.exe` (Windows). On Linux, run `./cpm-signal-generator`.
**Python:** `python signal_generator.py`

A console window shows:

```
website data stream: ws://127.0.0.1:8765/
Scenario Maker:      http://127.0.0.1:8765/
Ctrl+C to stop
```

The Scenario Maker opens in your browser. Leave the console open while testing. Closing it, or pressing Ctrl+C, stops the generator.

## 2. Use the Scenario Maker

When it starts, the generator plays the **demo**, which loops through every situation (about 100 s per loop):

normal 30 s → arm_detach 15 s → normal 15 s → torso_comp 15 s → normal 15 s → sensor_fault 10 s

| Panel | What to do with it |
|---|---|
| **Now playing** | Click an event to hold it until you change it. The chips show the running timeline, and the current step is highlighted. |
| **Timeline builder** | Make your own sequence. Pick an event and its seconds for each step, add or remove steps, turn loop on or off, then press **▶ Play timeline**. **Load demo** restores the default. |
| **Machine & patient** | Motor start/stop, plate bottom and top angle, cycle period, arm lag, detach severity, torso lean, and packet rate. A change applies as soon as you leave the box. |
| **Sensors** | Force a sensor state: AS5600 `OK/WEAK/STRONG/NA`, or either IMU `NA`. `auto` lets the event decide. **Press zero button** does what the device's zero button does. |
| **What the website receives** | The latest values being sent, and how many websites are connected |

The graph shows the plate (blue), arm (orange) and torso (green) over the last 30 s. The background is shaded by event.

**The events:**

| Event | What the website should see |
|---|---|
| `normal` | The arm follows the plate closely (gap stays under 5°). |
| `arm_detach` | The arm falls behind the plate. By default the gap reaches about 29° at the top. |
| `torso_comp` | The torso leans sideways (roll) as the plate rises, up to 12° by default. |
| `sensor_fault` | Repeats every 10 s: plate `WEAK` (noisy) for 4 s, then plate `NA` for 3 s, then arm `NA` for 3 s. |

### Example: test the website's arm-detach warning

1. Start the generator and open the website next to the Scenario Maker.
2. Click **normal**. The website should show no warning.
3. Click **arm_detach**. Within a few seconds, the website should warn once the plate−arm gap passes its threshold.
4. Set **Detach severity** to `5`. The gap becomes small (up to about 8°), which checks the website's "caution" range (5–10°).
5. Click **normal** again. The warning should clear.

To test several cases in a row without clicking, build them in the **Timeline builder**, e.g. normal 10 s → arm_detach 10 s → normal 10 s, with loop on.

## 3. Connect the website

Connect to `ws://127.0.0.1:8765`. Each message is one JSON packet:

```json
{
  "v": 1, "seq": 149, "t_ms": 2980, "ts": 1790230748005,
  "plate": { "status": "OK", "deg": 44.57, "raw_deg": 167.97, "rate": 23.62 },
  "arm": {
    "status": "OK",
    "abs":     { "yaw": 37.33, "pitch": 44.96, "roll": 0.56 },
    "rel":     { "yaw": 2.33,  "pitch": 39.82, "roll": 1.64 },
    "ang_vel": { "yaw": 0.89,  "pitch": 22.95, "roll": -1.3 },
    "accel":   { "x": -6.966, "y": 0.147, "z": 7.046 }
  },
  "torso": { "status": "OK", "abs": {…}, "rel": {…}, "ang_vel": {…}, "accel": {…} }
}
```

| Field | Unit | Meaning |
|---|---|---|
| `v` | – | Packet format version |
| `seq` | – | Counts up by 1 per packet. A gap means packets were dropped. |
| `t_ms` | ms | Time since the device started (ESP32 `millis()`). Use this for the x-axis. |
| `ts` | ms | Wall-clock time, Unix epoch (`new Date(ts)`) |
| `plate.status` | – | `OK`, `WEAK` (magnet too far), `STRONG` (magnet too close), or `NA` (no magnet or no sensor) |
| `plate.deg` | ° | Plate angle from the zero point (bottom) |
| `plate.raw_deg` | ° | Raw AS5600 reading, 0–360 |
| `plate.rate` | °/s | Plate angular velocity |
| `arm` / `torso` `.status` | – | `OK`, or `NA` (no data from that IMU) |
| `.abs` | ° | Yaw, pitch and roll as the sensor reports them (±180) |
| `.rel` | ° | Change from the zero point. This is the relative position. |
| `.ang_vel` | °/s | Angular velocity |
| `.accel` | m/s² | Acceleration, including gravity |

When a status is `NA`, its values are `null`, but the keys are still there. Check `status` before using the values.

React example:

```jsx
import { useEffect, useState } from "react";

export function useSensorStream(url = "ws://127.0.0.1:8765", keep = 500) {
  const [data, setData] = useState([]);
  useEffect(() => {
    const sock = new WebSocket(url);
    sock.onmessage = (e) => setData((d) => [...d.slice(-keep + 1), JSON.parse(e.data)]);
    return () => sock.close();
  }, [url, keep]);
  return data;
}

// chart rows: data.map(p => ({ t: p.t_ms / 1000, plate: p.plate.deg,
//                              arm: p.arm.rel?.pitch, torso: p.torso.rel?.roll }))
```

**Switching to the real device:** the ESP32 firmware sends this same format, so only the URL changes. On the ESP32, the BNO085 (UART-RVC mode) doesn't send angular velocity, so the firmware has to calculate `ang_vel` from the change in angle between samples, and `rel` from the zero button.

## 4. Build the standalone executable

```bash
python build.py
```

This installs PyInstaller if it's needed and creates `dist/cpm-signal-generator` (Linux) or `dist/cpm-signal-generator.exe` (Windows). It is one file of about 27 MB, with Python and the Scenario Maker inside. Hand out only that file.

PyInstaller can't cross-compile. **Build on Windows to get the `.exe`, and on Linux to get the Linux version.** A Linux build runs on the same or newer Linux versions.

## 5. Options

| Option | Default | Meaning |
|---|---|---|
| `--port` | `8765` | Port for both the website and the Scenario Maker |
| `--host` | `127.0.0.1` | `0.0.0.0` lets other PCs and phones on the same network connect (`ws://<this PC's IP>:8765`) |
| `--no-browser` | off | Don't open the Scenario Maker on start |

## 6. Troubleshooting

| Problem | Fix |
|---|---|
| `address already in use` | A generator is already running. Close the other console, or start this one with `--port 8766`. |
| Scenario Maker says *disconnected* | The generator was stopped. Start it again and press **Connect**. |
| Website gets nothing | Check the URL is `ws://…:8765` (not `http://`) and that the generator console is still open. |
| Windows: "Windows protected your PC" | The file isn't code-signed. Click **More info → Run anyway**. |
| Antivirus deletes the `.exe` | This is a known false alarm with PyInstaller files. Use `python signal_generator.py` instead. |
| Other devices can't connect | Start it with `--host 0.0.0.0` and allow it through the firewall when asked. |
