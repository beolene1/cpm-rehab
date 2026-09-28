/**
 * 자세 판정 기준 (판단 항목 3개 + 기기 상태 1개)
 *
 * 기기 동작: 팔을 앞으로 뻗은 수평 자세(어깨 굴곡 90°)가 판 0°.
 *           판이 0→45° 오르면 어깨 굴곡 90→135°.
 *
 * ┌ sensor_fault  : 판 WEAK/STRONG/NA 또는 팔/몸통 NA → 자세 판정 안 함 (믿을 수 없는 값으로 경고하지 않음)
 * ├ mismatch      : 팔이 판을 안 따라감 = 통증으로 버팀 / 스스로 들어 올림 / 팔이 판에서 뜸
 * │                 → 초기 수동운동 원칙("근육에 힘 빼기", "통증 없는 범위") 위반 신호
 * │                 판정: |(판 - 팔) - 영점 때의 (판 - 팔)| ≥ armGapDeg 가 armGapHoldMs 이상 지속
 * ├ compensation  : 기준 자세에서 몸통이 기울어짐. 앞으로 팔을 올릴 때는 뒤로 젖히는 것이 주된 보상.
 * │                 판정: max(|앞뒤 기울기|, |좌우 기울기|) (영점 대비) ≥ torsoTiltDeg 가 torsoHoldMs 이상 지속
 * └ normal
 *
 * 기준값 근거 (전부 임시값, 실물로 재조정):
 * - 팔 IMU 오차는 광학 모션캡처 대비 약 9~17° (Frontiers in Computer Science, 2024)
 *   → 15° 미만 기준은 센서 잡음만으로도 경고가 뜰 수 있음
 * - 몸통 IMU 오차는 약 2~4° (BMC Sports Sci Med Rehabil, 2024) → 몸통 판정은 비교적 신뢰 가능
 * - 과제 중 정상인 몸통 좌우 기울기 약 6°±3° (Sensors, 2025) → 10°부터 보상으로 봄
 * - 연구들은 고정값보다 개인 기준 자세 대비 편차를 씀 → 반드시 영점(기준 자세) 설정 후 판정
 * - 짧은 튐으로 경고가 깜빡이지 않도록 지속시간 조건을 둠
 * - 이 센서 구성(판·팔·가슴)으로는 어깨 으쓱(견갑 거상) 보상은 감지 불가
 */
import type { AlertKind, PlateStatus, ImuStatus, Settings } from '../types'

export interface JudgeInput {
  tMs: number // 패킷 t_ms
  plateStatus: PlateStatus
  armStatus: ImuStatus
  torsoStatus: ImuStatus
  plateDeg: number | null // 영점 적용 후
  armDeg: number | null // 영점 적용 후 (settings.armAxis)
  torsoPitch: number | null // 기준 자세 대비 앞뒤
  torsoRoll: number | null // 기준 자세 대비 좌우
}

export interface JudgeResult {
  alert: AlertKind
  armGap: number | null // 화면 표시·기록용
  torsoTilt: number | null
}

type Timers = { armSince: number | null; torsoSince: number | null }

/**
 * 상태(지속시간 타이머)를 가진 판정기. 패킷마다 judge() 호출.
 * armGap은 영점 때 이미 (판-팔) 기본 차이를 빼서 plateDeg/armDeg를 만들었다는 전제.
 */
export function createJudge(settings: Settings) {
  const timers: Timers = { armSince: null, torsoSince: null }

  function held(key: keyof Timers, active: boolean, now: number, holdMs: number) {
    if (!active) {
      timers[key] = null
      return false
    }
    if (timers[key] == null) timers[key] = now
    return now - (timers[key] as number) >= holdMs
  }

  return function judge(i: JudgeInput): JudgeResult {
    const plateBad = i.plateStatus !== 'OK'
    const armGap = i.plateDeg != null && i.armDeg != null ? Math.abs(i.plateDeg - i.armDeg) : null
    const torsoTilt =
      i.torsoPitch != null && i.torsoRoll != null ? Math.max(Math.abs(i.torsoPitch), Math.abs(i.torsoRoll)) : null

    if (plateBad || i.armStatus === 'NA' || i.torsoStatus === 'NA') {
      timers.armSince = timers.torsoSince = null
      return { alert: 'sensor_fault', armGap, torsoTilt }
    }
    const mismatch = held('armSince', (armGap ?? 0) >= settings.armGapDeg, i.tMs, settings.armGapHoldMs)
    const comp = held('torsoSince', (torsoTilt ?? 0) >= settings.torsoTiltDeg, i.tMs, settings.torsoHoldMs)
    return { alert: mismatch ? 'mismatch' : comp ? 'compensation' : 'normal', armGap, torsoTilt }
  }
}
