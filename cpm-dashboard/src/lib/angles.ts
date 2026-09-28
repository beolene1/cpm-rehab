/**
 * 패킷 → 화면 각도 3개 (+ 판정용 몸통 앞뒤/좌우). 순수 함수.
 *
 * 영점(Zero)이 있으면 웹 자체 영점 기준:
 *   plate.deg  ← wrap180(plate.raw_deg - zero.plateRaw)
 *   arm.deg    ← wrap180(arm.abs[axis] - zero.armAbs[axis])
 *   torso      ← abs.pitch/roll 을 기준 자세 대비로 → 표시값 = max(|앞뒤|, |좌우|)
 * 판·팔을 "같은 순간(팔이 판 위에 놓인 기준 자세)"에 영점 잡으므로
 * 판-팔 기본 차이는 자동으로 0이 됨 → judge.ts는 |판 - 팔|만 보면 됨.
 *
 * 영점이 없으면 기기/시뮬레이터가 준 값(plate.deg, rel)을 그대로 씀 (표시용, 판정은 안 함).
 * status가 OK가 아니면 IMU 값은 null. 판은 WEAK/STRONG이어도 값은 표시(카드에 경고 태그).
 */
import type { ArmAxis, Packet, SensorReading, Settings } from '../types'

export interface Zero {
  at: number // Date.now()
  plateRaw: number
  armAbs: Record<ArmAxis, number> // 축 설정을 나중에 바꿔도 되도록 3축 모두 저장
  torsoPitch: number
  torsoRoll: number
}

export interface Angles {
  plate: SensorReading
  arm: SensorReading
  torso: SensorReading
  torsoPitch: number | null // 기준 자세 대비 앞뒤 (판정용)
  torsoRoll: number | null // 기준 자세 대비 좌우 (판정용)
}

export const wrap180 = (a: number) => ((((a + 180) % 360) + 360) % 360) - 180
const sub = (v: number | null, z: number) => (v == null ? null : wrap180(v - z))

export function packetToAngles(p: Packet, settings: Settings, zero: Zero | null): Angles {
  const ax = settings.armAxis
  const plateOk = p.plate.status !== 'NA'
  const armOk = p.arm.status === 'OK'
  const torsoOk = p.torso.status === 'OK'

  const plateDeg = !plateOk ? null : zero ? sub(p.plate.raw_deg, zero.plateRaw) : p.plate.deg
  const armDeg = !armOk ? null : zero ? sub(p.arm.abs[ax], zero.armAbs[ax]) : p.arm.rel[ax]
  const tp = !torsoOk ? null : zero ? sub(p.torso.abs.pitch, zero.torsoPitch) : p.torso.rel.pitch
  const tr = !torsoOk ? null : zero ? sub(p.torso.abs.roll, zero.torsoRoll) : p.torso.rel.roll
  const torsoDeg = tp != null && tr != null ? Math.max(Math.abs(tp), Math.abs(tr)) : null

  return {
    plate: { deg: plateDeg, status: p.plate.status },
    arm: { deg: armDeg, status: p.arm.status },
    torso: { deg: torsoDeg, status: p.torso.status },
    torsoPitch: tp,
    torsoRoll: tr,
  }
}

/** 현재 패킷으로 영점 생성. 세 센서가 모두 OK가 아니면 null (믿을 수 없는 값으로 영점 잡지 않음) */
export function makeZero(p: Packet): Zero | null {
  if (p.plate.status !== 'OK' || p.arm.status !== 'OK' || p.torso.status !== 'OK') return null
  const { raw_deg } = p.plate
  const a = p.arm.abs
  const t = p.torso.abs
  if (raw_deg == null || a.pitch == null || a.roll == null || a.yaw == null || t.pitch == null || t.roll == null) return null
  return { at: Date.now(), plateRaw: raw_deg, armAbs: { pitch: a.pitch, roll: a.roll, yaw: a.yaw }, torsoPitch: t.pitch, torsoRoll: t.roll }
}

// 새로고침해도 유지 (센서를 다시 붙이면 다시 저장해야 함)
const KEY = 'cpm.zero.v1'
export function loadZero(): Zero | null {
  try {
    const z = JSON.parse(localStorage.getItem(KEY) ?? 'null')
    return z && typeof z.plateRaw === 'number' && z.armAbs ? (z as Zero) : null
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
