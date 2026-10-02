/**
 * 자세 판정 기준 (판단 항목 4개 + 기기 상태 1개)
 *
 * 기기 동작 (2026-09-29 확정): 팔꿈치 운동. 경첩 = 팔꿈치 위치, 하완을 판에 올리고
 * 판이 올라가며 팔꿈치가 굽혀짐. 상완은 몸 옆에 내려둔 채 가만히.
 * 대상: 어깨 수술 후 팔걸이 고정 기간 → 어깨는 보호하면서 팔꿈치가 굳지 않게.
 *
 * 각도는 모두 "기준 자세 대비 기울기" (lib/angles.ts). 우선순위 = 위에서부터.
 * ┌ sensor_fault  : 판 NA 또는 하완/상완/몸통 NA → 자세 판정 안 함
 * │                 (판 WEAK/STRONG은 값이 나오므로 판정은 계속, 카드에 경고 태그만)
 * ├ upper_arm     : 상완이 기준 자세에서 움직임 = 어깨를 씀. 이 환자군에서 가장 중요한 안전 경고.
 * │                 상완이 움직이면 하완 기울기도 같이 바뀌어 mismatch도 뜨기 쉬우므로, 원인인 상완을 먼저 보여줌.
 * │                 판정: 상완 움직임 ≥ upperMoveDeg 가 upperHoldMs 이상 지속
 * ├ mismatch      : 하완이 판을 안 따라감 = 통증으로 버팀 / 스스로 들어 올림 / 팔이 판에서 뜸
 * │                 판정: |판 각도 - 하완 기울기| ≥ armGapDeg 가 armGapHoldMs 이상 지속
 * ├ compensation  : 기준 자세에서 몸통이 기울어짐 (뒤로 젖힘·옆으로 기울임·앞으로 숙임 모두)
 * │                 판정: 몸통 기울기 ≥ torsoTiltDeg 가 torsoHoldMs 이상 지속
 * └ normal
 *
 * 기준값 근거 (전부 임시값, 실물로 재조정):
 * - 팔 IMU 오차는 광학 모션캡처 대비 약 9~17° (Frontiers in Computer Science, 2024) → 15° 미만은 오경보 위험
 * - 몸통 IMU 오차는 약 2~4° (BMC Sports Sci Med Rehabil, 2024)
 * - 과제 중 정상인 몸통 좌우 기울기 약 6°±3° (Sensors, 2025) → 10°부터 보상으로 봄
 * - 개인 기준 자세 대비 편차로 판정 → 반드시 영점(기준 자세) 설정 후 판정
 * - 감지 불가: 어깨 으쓱(견갑 거상, 평행이동), 수직축 둘레 회전(상완 안팎 돌리기, 몸통 비틀기)
 */
import type { AlertKind, PlateStatus, ImuStatus, Settings } from '../types'

export interface JudgeInput {
  tMs: number // 패킷 t_ms
  plateStatus: PlateStatus
  armStatus: ImuStatus
  upperStatus: ImuStatus | null // null = 상완 센서 없는 입력 (판정 생략)
  torsoStatus: ImuStatus
  plateDeg: number | null // 영점 적용 후
  armDeg: number | null // 하완 기울기
  upperDeg: number | null // 상완 움직임
  torsoDeg: number | null // 몸통 기울기
}

export interface JudgeResult {
  alert: AlertKind
  armGap: number | null // 화면 표시·기록용 |판 - 하완|
  upperMove: number | null
  torsoTilt: number | null
}

type Timers = { armSince: number | null; upperSince: number | null; torsoSince: number | null }

/** 상태(지속시간 타이머)를 가진 판정기. 패킷마다 judge() 호출. */
export function createJudge(settings: Settings) {
  const timers: Timers = { armSince: null, upperSince: null, torsoSince: null }

  function held(key: keyof Timers, active: boolean, now: number, holdMs: number) {
    if (!active) {
      timers[key] = null
      return false
    }
    if (timers[key] == null) timers[key] = now
    return now - (timers[key] as number) >= holdMs
  }

  return function judge(i: JudgeInput): JudgeResult {
    const armGap = i.plateDeg != null && i.armDeg != null ? Math.abs(i.plateDeg - i.armDeg) : null
    const upperMove = i.upperDeg
    const torsoTilt = i.torsoDeg

    if (i.plateStatus === 'NA' || i.armStatus === 'NA' || i.torsoStatus === 'NA' || i.upperStatus === 'NA') {
      timers.armSince = timers.upperSince = timers.torsoSince = null
      return { alert: 'sensor_fault', armGap, upperMove, torsoTilt }
    }
    const upper = held('upperSince', (upperMove ?? 0) >= settings.upperMoveDeg, i.tMs, settings.upperHoldMs)
    const mismatch = held('armSince', (armGap ?? 0) >= settings.armGapDeg, i.tMs, settings.armGapHoldMs)
    const comp = held('torsoSince', (torsoTilt ?? 0) >= settings.torsoTiltDeg, i.tMs, settings.torsoHoldMs)
    const alert: AlertKind = upper ? 'upper_arm' : mismatch ? 'mismatch' : comp ? 'compensation' : 'normal'
    return { alert, armGap, upperMove, torsoTilt }
  }
}
