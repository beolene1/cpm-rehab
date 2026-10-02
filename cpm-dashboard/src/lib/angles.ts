/**
 * 패킷 → 화면 각도. (2026-10-01 실기기 연결 때 방식 변경)
 *
 * IMU 각도 = "기준 자세 때의 중력 방향"과 "지금 중력 방향" 사이의 각도.
 *   - 센서를 어느 방향으로 붙였든(뒤집어도, 돌려도) 같은 값 → 축 선택·부호 설정이 필요 없음
 *   - BNO085 Euler pitch ±90° 근처에서 yaw/roll이 흔들리는 문제와 무관
 *   - 수직축 둘레 회전(상완 안팎 돌리기, 몸통 비틀기)은 못 잡음
 * 중력 방향은 가속도(accel)를 약 0.1초 지수평활(GravitySmoother)해서 씀. CPM은 느리게 움직여서
 * 움직임에 의한 가속도는 작음.
 *
 *   plate  = |wrap180(raw_deg - 영점)|   (판은 바닥에서 한쪽으로만 올라가므로 방향 설정 불필요)
 *   arm    = 하완 기울기 (판을 따라가면 판 각도와 같아야 함)
 *   upper  = 상완 움직임 (가만히 있어야 함)
 *   torso  = 몸통 기울기
 *
 * 영점이 없으면 IMU 값은 null (기준 자세 없이는 의미 없음). 판은 기기 값을 그대로 표시.
 * 판은 WEAK/STRONG이어도 값을 씀(카드에 경고 태그). NA일 때만 null.
 */
import type { ImuBlock, Packet, SensorReading } from '../types'

export type G3 = [number, number, number]
type ImuKey = 'arm' | 'upper' | 'torso'

export interface Zero {
  v: 2
  at: number // Date.now()
  plateRaw: number
  arm: G3
  torso: G3
  upper: G3 | null // 상완 센서가 없던 입력(시뮬레이터)이면 null
}

/** 평활한 중력 방향. 센서 값이 없으면 null */
export type Gravity = Record<ImuKey, G3 | null>

export interface Angles {
  plate: SensorReading
  arm: SensorReading
  upper: SensorReading | null // 상완 센서가 없는 입력이면 null
  torso: SensorReading
}

export const wrap180 = (a: number) => ((((a + 180) % 360) + 360) % 360) - 180

const R2D = 180 / Math.PI
/** 두 중력 방향 사이 각도 (°) */
export function tiltBetween(a: G3, b: G3) {
  const na = Math.hypot(...a)
  const nb = Math.hypot(...b)
  if (na < 1e-6 || nb < 1e-6) return null
  const c = (a[0] * b[0] + a[1] * b[1] + a[2] * b[2]) / (na * nb)
  return Math.acos(Math.max(-1, Math.min(1, c))) * R2D
}

const okAccel = (b: ImuBlock | undefined): G3 | null => {
  if (!b || b.status !== 'OK') return null
  const { x, y, z } = b.accel
  return x == null || y == null || z == null ? null : [x, y, z]
}

/**
 * 가속도 → 중력 방향 지수평활 (패킷마다 push). 50Hz 기준
 *   팔(BNO085): alpha 0.2 ≈ 0.1초 — 판을 따라가는 움직임을 늦지 않게
 *   몸통(GY-521): alpha 0.1 ≈ 0.2초 — 원시 가속도라 조금 더 세게 (0.3초는 둔해서 되돌림)
 */
const ALPHA: Record<ImuKey, number> = { arm: 0.2, upper: 0.2, torso: 0.1 }
export class GravitySmoother {
  private g: Gravity = { arm: null, upper: null, torso: null }
  push(p: Packet): Gravity {
    const next: Gravity = { arm: null, upper: null, torso: null }
    for (const k of ['arm', 'upper', 'torso'] as const) {
      const a = okAccel(p[k])
      const prev = this.g[k]
      next[k] = !a ? null : !prev ? a : [0, 1, 2].map((i) => prev[i] + ALPHA[k] * (a[i] - prev[i])) as G3
    }
    this.g = next
    return next
  }
  reset() {
    this.g = { arm: null, upper: null, torso: null }
  }
}

function imuReading(b: ImuBlock, g: G3 | null, ref: G3 | null | undefined): SensorReading {
  if (b.status !== 'OK') return { deg: null, status: 'NA' }
  return { deg: g && ref ? tiltBetween(g, ref) : null, status: 'OK' }
}

export function packetToAngles(p: Packet, g: Gravity, zero: Zero | null): Angles {
  const plateOk = p.plate.status !== 'NA' && p.plate.raw_deg != null
  const plateDeg = !plateOk ? null : zero ? Math.abs(wrap180(p.plate.raw_deg! - zero.plateRaw)) : (p.plate.deg ?? p.plate.raw_deg)
  return {
    plate: { deg: plateDeg, status: p.plate.status },
    arm: imuReading(p.arm, g.arm, zero?.arm),
    upper: p.upper ? imuReading(p.upper, g.upper, zero?.upper) : null,
    torso: imuReading(p.torso, g.torso, zero?.torso),
  }
}

/**
 * 현재 패킷으로 영점(기준 자세) 생성. 믿을 수 없는 값으로 영점 잡지 않도록
 * 판 값이 있고(WEAK 허용) 모든 IMU가 OK일 때만. 아니면 null.
 */
export function makeZero(p: Packet, g: Gravity): Zero | null {
  if (p.plate.status === 'NA' || p.plate.raw_deg == null) return null
  if (!g.arm || !g.torso) return null
  if (p.upper && !g.upper) return null
  return { v: 2, at: Date.now(), plateRaw: p.plate.raw_deg, arm: g.arm, torso: g.torso, upper: p.upper ? g.upper : null }
}

// 새로고침해도 유지 (센서를 다시 붙이면 다시 저장해야 함). 형식이 바뀌어 v2
const KEY = 'cpm.zero.v2'
export function loadZero(): Zero | null {
  try {
    const z = JSON.parse(localStorage.getItem(KEY) ?? 'null')
    return z && z.v === 2 && typeof z.plateRaw === 'number' && Array.isArray(z.arm) && Array.isArray(z.torso) ? (z as Zero) : null
  } catch {
    return null
  }
}
export function storeZero(z: Zero | null) {
  try {
    if (z) localStorage.setItem(KEY, JSON.stringify(z))
    else localStorage.removeItem(KEY)
  } catch {
    /* 저장 실패해도 이번 세션에선 동작 */
  }
}
