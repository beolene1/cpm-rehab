/**
 * 입력단. 개발용 WebSocketSource / 실기기용 SerialSource 모두
 * "JSON 한 줄 → Packet" 으로 통일해서 useLiveData 에 넘김.
 *
 * 받는 형식 2가지 (parsePacket이 알아서 구분):
 *   v: 1      signal_generator README 형식
 *   v: "raw1" 실기기 펌웨어 tools/firmware/raw_recorder (필터 없는 원시값)
 *             fa = 하완 BNO085 → arm, ua = 상완 BNO085 → upper, to = 몸통 GY-521 → torso, pl = AS5600 → plate
 */
import type { Euler, ImuBlock, Packet, PlateStatus, Vec3 } from '../types'

/** 전송 계층 상태만. "데이터가 실제로 오는지"는 useLiveData가 패킷 수신 시각으로 판단 */
export type LinkState = 'connecting' | 'open' | 'closed'

export interface SourceHandlers {
  onPacket: (p: Packet, recvAt: number) => void // recvAt = 웹 수신 시각(Date.now), 패킷 ts는 무시
  onLink: (s: LinkState) => void
}

export interface PacketSource {
  start(h: SourceHandlers): void
  stop(): void
  /** 사용자가 Connect 버튼을 눌렀을 때. WS: 대기 중인 재시도를 즉시 실행 / Serial: requestPort */
  retryNow(): void
}

// ─── 파싱 ───────────────────────────────────────────────────
const num = (v: unknown): number | null => (typeof v === 'number' && Number.isFinite(v) ? v : null)
const obj = (v: unknown): Record<string, unknown> => (v && typeof v === 'object' ? (v as Record<string, unknown>) : {})
const euler = (v: unknown): Euler => {
  const o = obj(v)
  return { yaw: num(o.yaw), pitch: num(o.pitch), roll: num(o.roll) }
}
const vec3 = (v: unknown): Vec3 => {
  const o = obj(v)
  return { x: num(o.x), y: num(o.y), z: num(o.z) }
}
const PLATE_STATUS: PlateStatus[] = ['OK', 'WEAK', 'STRONG', 'NA']

function imu(v: unknown): ImuBlock {
  const o = obj(v)
  return {
    status: o.status === 'OK' ? 'OK' : 'NA', // 모르는 값·누락은 NA로
    abs: euler(o.abs),
    rel: euler(o.rel),
    ang_vel: euler(o.ang_vel),
    accel: vec3(o.accel),
  }
}

// ─── 실기기 raw1 → Packet ───
const arr3 = (v: unknown): [number, number, number] | null =>
  Array.isArray(v) && v.length === 3 && v.every((x) => typeof x === 'number' && Number.isFinite(x)) ? (v as [number, number, number]) : null
const NA_EULER: Euler = { yaw: null, pitch: null, roll: null }
const NA_VEC: Vec3 = { x: null, y: null, z: null }
const NA_IMU: ImuBlock = { status: 'NA', abs: NA_EULER, rel: NA_EULER, ang_vel: NA_EULER, accel: NA_VEC }

/** BNO085 {ypr, acc} 또는 GY-521 {acc, gyr}. 값이 없으면(null) NA */
function rawImu(v: unknown): ImuBlock {
  const o = obj(v)
  const acc = arr3(o.acc)
  if (!v || !acc) return NA_IMU
  const ypr = arr3(o.ypr)
  const gyr = arr3(o.gyr)
  return {
    status: 'OK',
    abs: ypr ? { yaw: ypr[0], pitch: ypr[1], roll: ypr[2] } : NA_EULER,
    rel: NA_EULER,
    ang_vel: gyr ? { yaw: gyr[2], pitch: gyr[1], roll: gyr[0] } : NA_EULER,
    accel: { x: acc[0], y: acc[1], z: acc[2] },
  }
}

function fromRaw1(o: Record<string, unknown>, seq: number, t_ms: number): Packet {
  const pl = obj(o.pl)
  const plateDeg = num(pl.deg)
  const st = PLATE_STATUS.includes(pl.st as PlateStatus) ? (pl.st as PlateStatus) : 'NA'
  const fix = Array.isArray(o.fix) && o.fix.length === 2 ? (o.fix as [number, number]) : undefined
  return {
    v: 1,
    seq,
    t_ms,
    ts: 0,
    // AS5600: deg = 0~360 절대각 → raw_deg 로. 영점은 웹에서
    plate: { status: o.pl && plateDeg != null ? st : 'NA', deg: null, raw_deg: plateDeg, rate: null },
    arm: rawImu(o.fa),
    upper: rawImu(o.ua),
    torso: rawImu(o.to),
    fix,
  }
}

/** 한 줄 → Packet. '{'로 시작하지 않거나 깨진 줄, 필수 필드 없는 줄은 null (던지지 않음) */
export function parsePacket(line: string): Packet | null {
  const s = line.trim()
  if (!s.startsWith('{')) return null
  let raw: unknown
  try {
    raw = JSON.parse(s)
  } catch {
    return null
  }
  const o = obj(raw)
  const seq = num(o.seq)
  const t_ms = num(o.t_ms)
  if (seq == null || t_ms == null) return null
  if (o.v === 'raw1') return fromRaw1(o, seq, t_ms)
  const p = obj(o.plate)
  const status = PLATE_STATUS.includes(p.status as PlateStatus) ? (p.status as PlateStatus) : 'NA'
  return {
    v: num(o.v) ?? 0,
    seq,
    t_ms,
    ts: num(o.ts) ?? 0,
    plate: { status, deg: num(p.deg), raw_deg: num(p.raw_deg), rate: num(p.rate) },
    arm: imu(o.arm),
    torso: imu(o.torso),
  }
}

// ─── WebSocket (signal_generator, 개발용) ────────────────────
export class WebSocketSource implements PacketSource {
  private ws: WebSocket | null = null
  private h: SourceHandlers | null = null
  private retryTimer: ReturnType<typeof setTimeout> | undefined
  private retryMs = 500
  private stopped = true
  private url: string

  constructor(url: string) {
    this.url = url
  }

  start(h: SourceHandlers) {
    this.h = h
    this.stopped = false
    this.open()
  }

  stop() {
    this.stopped = true
    clearTimeout(this.retryTimer)
    if (this.ws) {
      this.ws.onclose = this.ws.onmessage = this.ws.onopen = this.ws.onerror = null
      this.ws.close()
      this.ws = null
    }
    this.h?.onLink('closed')
  }

  retryNow() {
    if (this.stopped || this.ws) return // 이미 연결 중/연결됨
    clearTimeout(this.retryTimer)
    this.retryMs = 500
    this.open()
  }

  private open() {
    this.h?.onLink('connecting')
    const ws = new WebSocket(this.url)
    this.ws = ws
    ws.onopen = () => {
      this.retryMs = 500
      this.h?.onLink('open')
    }
    ws.onmessage = (e) => {
      if (typeof e.data !== 'string') return
      const now = Date.now()
      // 실기기(시리얼)와 같은 규칙: 줄 단위로 나눠서 파싱
      for (const line of e.data.split('\n')) {
        const p = parsePacket(line)
        if (p) this.h?.onPacket(p, now)
      }
    }
    ws.onclose = () => {
      this.ws = null
      if (this.stopped) return
      this.h?.onLink('closed')
      this.retryTimer = setTimeout(() => this.open(), this.retryMs)
      this.retryMs = Math.min(this.retryMs * 2, 5000) // 0.5 → 1 → 2 → 4 → 5초
    }
    ws.onerror = () => {} // onclose가 뒤따라 옴
  }
}

// ─── USB 시리얼 (실기기, Chrome/Edge 데스크톱 전용) ───────────
// TypeScript 기본 타입에 Web Serial이 없어서 쓰는 부분만 정의
interface SPort {
  open(o: { baudRate: number; bufferSize?: number }): Promise<void>
  close(): Promise<void>
  readable: ReadableStream<Uint8Array> | null
  setSignals(s: { dataTerminalReady?: boolean; requestToSend?: boolean }): Promise<void>
  getInfo(): { usbVendorId?: number; usbProductId?: number }
}
interface SSerial extends EventTarget {
  requestPort(o?: object): Promise<SPort>
  getPorts(): Promise<SPort[]>
}
const webSerial = () => (navigator as unknown as { serial?: SSerial }).serial
export const serialSupported = () => !!webSerial()

/**
 * ESP32 USB 시리얼 수신.
 * - 처음엔 사용자가 Connect Device를 눌러 포트를 골라야 함 (브라우저 규칙). 한 번 허락한 포트는 다음부터 자동으로 엶.
 * - 포트를 열면 ESP32를 한 번 재시작 (EN 버튼과 같음. 열 때 보드가 리셋 상태로 멈추는 문제 방지)
 * - 데이터가 3초 넘게 안 오면 ESP32 자동 재시작 (10초에 한 번까지)
 * - USB를 뽑았다 다시 꽂으면 같은 보드면 자동으로 다시 엶
 */
export class SerialSource implements PacketSource {
  private h: SourceHandlers | null = null
  private port: SPort | null = null
  private reader: ReadableStreamDefaultReader<Uint8Array> | null = null
  private info: { usbVendorId?: number; usbProductId?: number } | null = null
  private stopped = true
  private opening = false
  private lastLineAt = 0
  private openedAt = 0
  private lastReset = 0
  private watchdog: ReturnType<typeof setInterval> | undefined
  private baud: number

  constructor(baud = 460800) {
    this.baud = baud
  }

  start(h: SourceHandlers) {
    this.h = h
    this.stopped = false
    const ser = webSerial()
    if (!ser) {
      h.onLink('closed')
      return
    }
    ser.addEventListener('connect', this.onUsbConnect)
    ser.addEventListener('disconnect', this.onUsbDisconnect)
    this.watchdog = setInterval(this.checkStall, 500)
    // 전에 허락한 포트가 있으면 버튼 없이 바로 연결
    void ser.getPorts().then((ports) => {
      if (!this.stopped && !this.port && ports.length) void this.open(ports[0])
    })
  }

  stop() {
    this.stopped = true
    clearInterval(this.watchdog)
    const ser = webSerial()
    ser?.removeEventListener('connect', this.onUsbConnect)
    ser?.removeEventListener('disconnect', this.onUsbDisconnect)
    void this.close()
    this.h?.onLink('closed')
  }

  /** Connect Device 버튼 (사용자 클릭 안에서 불려야 포트 선택 창이 뜸) */
  retryNow() {
    const ser = webSerial()
    if (this.stopped || !ser) return
    if (this.port) {
      void this.resetEsp32() // 포트는 열려 있는데 데이터가 없음 → 보드 재시작
      return
    }
    ser.requestPort().then((p) => this.open(p), () => {}) // 취소하면 아무것도 안 함
  }

  private async open(port: SPort) {
    if (this.opening || this.port) return
    this.opening = true
    this.h?.onLink('connecting')
    try {
      await port.open({ baudRate: this.baud, bufferSize: 1 << 16 })
    } catch (e) {
      // 이미 열린 포트(InvalidStateError)는 그대로 씀. 그 외(다른 프로그램이 사용 중 등)는 실패
      if (!(e instanceof DOMException && e.name === 'InvalidStateError')) {
        console.warn('[serial] open failed', e)
        this.opening = false
        this.h?.onLink('closed')
        return
      }
    }
    this.opening = false
    if (this.stopped) {
      await port.close().catch(() => {})
      return
    }
    this.port = port
    this.info = port.getInfo()
    this.openedAt = Date.now()
    this.h?.onLink('open')
    void this.readLoop(port)
    await this.resetEsp32()
  }

  private async close() {
    const p = this.port
    this.port = null
    try {
      await this.reader?.cancel()
    } catch {
      /* 이미 끊김 */
    }
    try {
      await p?.close()
    } catch {
      /* 이미 닫힘 */
    }
  }

  private async readLoop(port: SPort) {
    const dec = new TextDecoder()
    let buf = ''
    while (!this.stopped && this.port === port && port.readable) {
      const reader = port.readable.getReader()
      this.reader = reader
      try {
        for (;;) {
          const { value, done } = await reader.read()
          if (done) break
          buf += dec.decode(value, { stream: true })
          let i
          while ((i = buf.indexOf('\n')) >= 0) {
            const line = buf.slice(0, i)
            buf = buf.slice(i + 1)
            this.lastLineAt = Date.now()
            const p = parsePacket(line)
            if (p) this.h?.onPacket(p, this.lastLineAt)
          }
          if (buf.length > 16384) buf = '' // 줄바꿈 없는 쓰레기 방지
        }
      } catch {
        // 버퍼 넘침·프레임 오류 등은 계속 읽음. 장치가 빠지면 port.readable 이 null 이 되어 끝남
      } finally {
        try {
          reader.releaseLock()
        } catch {
          /* 무시 */
        }
      }
    }
    if (this.port === port) {
      this.port = null
      if (!this.stopped) this.h?.onLink('closed')
    }
  }

  /** EN 버튼과 같은 재시작: RTS로 EN을 잠깐 LOW, DTR(GPIO0)은 HIGH 유지 → 일반 부팅 */
  private async resetEsp32() {
    const p = this.port
    if (!p) return
    this.lastReset = Date.now()
    try {
      await p.setSignals({ dataTerminalReady: false, requestToSend: true })
      await new Promise((r) => setTimeout(r, 120))
      await p.setSignals({ dataTerminalReady: false, requestToSend: false })
    } catch {
      /* 신호 제어가 안 되는 보드면 무시 (EN 버튼으로 대신) */
    }
  }

  private checkStall = () => {
    if (!this.port) return
    const now = Date.now()
    const since = Math.max(this.lastLineAt, this.openedAt)
    if (now - since > 3000 && now - this.lastReset > 10_000) {
      console.warn('[serial] no data for 3s → ESP32 reset')
      void this.resetEsp32()
    }
  }

  private onUsbConnect = (e: Event) => {
    const p = e.target as unknown as SPort
    const i = p.getInfo?.() ?? {}
    if (this.stopped || this.port) return
    if (!this.info || (i.usbVendorId === this.info.usbVendorId && i.usbProductId === this.info.usbProductId)) void this.open(p)
  }

  private onUsbDisconnect = (e: Event) => {
    if (e.target === this.port) void this.close().then(() => this.h?.onLink('closed'))
  }
}
