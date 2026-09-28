import type { Settings } from './types'

export const DEFAULT_SETTINGS: Settings = {
  source: 'simulator',
  targetReps: 20,
  dailyTargetReps: 80,
  repMinRangeDeg: 10, // 이보다 작은 움직임은 반복으로 안 셈
  armAxis: 'pitch',
  // 아래 4개는 전부 임시값 — 실물 부착 후 재조정. 근거는 lib/judge.ts 주석 참고
  armGapDeg: 15, // 팔 IMU 오차(약 9~17°)보다 작게 잡으면 오경보가 잦음
  armGapHoldMs: 1500,
  torsoTiltDeg: 10, // 정상인도 과제 중 약 6°(±3°) 흔들림
  torsoHoldMs: 1000,
}

export const LIVE_CHART_WINDOW_SEC = 30
export const SIMULATOR_URL = 'ws://127.0.0.1:8765'

/** 화면 갱신 간격(ms). 패킷은 50Hz지만 숫자·그래프는 10Hz면 충분 */
export const UI_TICK_MS = 100
/** 이 시간 동안 패킷이 없으면 데이터 끊김으로 봄 */
export const STALE_MS = 1500
/** 데이터가 끊긴 뒤 이 시간까지는 '재연결 중', 넘으면 '끊김' (ESP32 리셋은 보통 1~2초) */
export const RECONNECT_GRACE_MS = 10_000
/** Connect 버튼을 누른 뒤 '재연결 중'으로 보여줄 시간 */
export const MANUAL_CONNECT_MS = 3000
/** 마지막 세트가 끝난 뒤 이 시간이 지나서 Start Set 하면 새 세션 */
export const SESSION_GAP_MS = 30 * 60_000
/** 세션 기록용 판 각도 샘플 간격 */
export const SESSION_SAMPLE_MS = 1000
/** 원본 기록(CSV raw) 샘플 간격 — 10Hz, 20분에 약 1만 2천 행 */
export const RAW_SAMPLE_MS = 100
