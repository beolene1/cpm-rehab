/**
 * 입력단. 개발용 WebSocketSource / 실기기용 SerialSource(추후) 모두
 * "JSON 한 줄 → Packet" 으로 통일해서 useLiveData 에 넘김.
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
