// ─────────────────────────────────────────────────────────────
// 1) 기기에서 오는 원본 패킷
//    signal_generator README v1 과 실기기 펌웨어(raw_recorder, v:"raw1")를
//    lib/source.ts 의 parsePacket 이 모두 이 타입으로 바꿈.
//    실기기: arm = 하완 BNO085, upper = 상완 BNO085, torso = 몸통 GY-521, plate = AS5600
// ─────────────────────────────────────────────────────────────
export type PlateStatus = 'OK' | 'WEAK' | 'STRONG' | 'NA'
export type ImuStatus = 'OK' | 'NA'

export interface Euler { yaw: number | null; pitch: number | null; roll: number | null }
export interface Vec3 { x: number | null; y: number | null; z: number | null }

export interface ImuBlock {
  status: ImuStatus
  abs: Euler
  rel: Euler
  ang_vel: Euler
  accel: Vec3
}

export interface Packet {
  v: number
  seq: number
  t_ms: number // x축 기준
  ts: number // 신뢰 불가 → 사용 안 함
  plate: { status: PlateStatus; deg: number | null; raw_deg: number | null; rate: number | null }
  arm: ImuBlock // 하완(전완). 판 위에 놓임
  torso: ImuBlock
  upper?: ImuBlock // 상완. 실기기만 있음 (시뮬레이터 = undefined → 상완 판정 안 함)
  fix?: [number, number] // 펌웨어 자동 복구 횟수 [하완, 상완]
}

// ─────────────────────────────────────────────────────────────
// 2) 화면이 받는 값 (View Model)
//    컴포넌트는 패킷을 모르고 이 타입만 봄.
//    훅(useLiveData 등)이 "패킷 → 이 타입" 변환을 책임짐.
// ─────────────────────────────────────────────────────────────
export type ConnectionState = 'connected' | 'disconnected' | 'reconnecting'

/**
 * 배너 상태. 자세 판단 4개(normal / upper_arm / mismatch / compensation) + 기기 상태 1개(sensor_fault).
 * 우선순위: sensor_fault > upper_arm > mismatch > compensation > normal  (판정 기준: lib/judge.ts)
 */
export type AlertKind = 'normal' | 'upper_arm' | 'mismatch' | 'compensation' | 'sensor_fault'

export type SensorStatus = PlateStatus // IMU는 OK/NA만 씀

export interface SensorReading {
  deg: number | null // 영점 적용 후 표시 각도. NA면 null
  status: SensorStatus
}

export interface SetState {
  running: boolean
  reps: number
  elapsedMs: number
  maxDeg: number | null
  minDeg: number | null
}

/** 실시간 그래프용. t는 초 단위(t_ms/1000), 최근 30초만 */
export interface ChartSeries {
  t: number[]
  plate: (number | null)[]
  arm: (number | null)[]
  upper: (number | null)[]
  torso: (number | null)[]
}

export interface LiveView {
  connection: ConnectionState
  plate: SensorReading
  arm: SensorReading // 하완: 기준 자세 대비 기울기
  upper: SensorReading | null // 상완: 기준 자세 대비 움직임. 센서가 없는 입력(시뮬레이터)이면 null
  torso: SensorReading // 몸통: 기준 자세 대비 기울기
  alert: AlertKind
  armAlert: 'none' | 'warning' // 하완 카드 점
  upperAlert: 'none' | 'warning' // 상완 카드 점
  torsoAlert: 'none' | 'warning' // 몸통 카드 점
  set: SetState
  chart: ChartSeries
  lastZeroAt: number | null // 영점 저장 시각(Date.now)
}

export interface LiveActions {
  connect: () => void
  startSet: () => void
  stopSet: () => void
  saveZero: () => void
}

// ─── 세션 기록 ───
// 세션 = 세트 여러 개. 저장: IndexedDB (lib/sessionStore.ts). 기록 생성: lib/recorder.ts
// 시각은 모두 웹이 기록한 Date.now() (기기 ts는 신뢰 불가)

/** 정상이 아닌 판정 */
export type Issue = Exclude<AlertKind, 'normal'>

/** 경고 종류별 횟수·총 지속시간 */
export type AlertSummary = Partial<Record<Issue, { count: number; ms: number }>>

/** 세트(Round) 요약 */
export interface RoundRecord {
  index: number // 1부터
  startedAt: number
  reps: number
  maxDeg: number
  minDeg: number
  durationMs: number
  alerts: AlertSummary
}

/** 반복 1회 기록 */
export interface RepRecord {
  set: number
  rep: number // 세트 안에서 1부터
  startedAt: number // 직전 반복이 끝난 시각 (첫 회는 세트 시작)
  durationMs: number
  peakDeg: number // 이번 회 판 최고 각도
  maxArmGap: number | null // 이번 회 최대 |판-하완| (영점 후에만)
  maxUpperMove?: number | null // 이번 회 최대 상완 움직임 (영점 후에만)
  maxTorsoTilt: number | null // 이번 회 최대 몸통 기울기 (영점 후에만)
  issues: Issue[] // 이번 회 중 켜졌던 경고
}

/** 경고 1건 (켜진 순간 ~ 꺼진 순간). 판정의 지속시간 조건을 통과한 뒤부터 기록됨 */
export interface AlertEvent {
  set: number
  kind: Issue
  startedAt: number
  durationMs: number
  plateDeg: number | null // 켜질 때 판 각도
  peak: number | null // mismatch: 최대 판-하완 차이 / upper_arm: 최대 상완 움직임 / compensation: 최대 몸통 기울기 / sensor_fault: 없음
}

export interface SessionRecord {
  id: string
  startedAt: number
  rounds: RoundRecord[]
  reps: RepRecord[]
  alerts: AlertEvent[]
  /** 판 각도 요약 시계열 (History 그래프). t = 세션 시작 후 초, 1초 간격. 세트 사이는 null로 끊음 */
  angleSeries: { t: number[]; deg: (number | null)[] }
}

/**
 * 원본 기록 1행 (10Hz). 용량을 줄이려고 배열로 저장. 열 순서 = RAW_COLUMNS (lib/csv.ts)
 * [세션 시작 후 초, 세트, 기기 t_ms, 판, 하완, 상완, 몸통, 판 상태, 하완 상태, 상완 상태, 몸통 상태, 판-하완 차이, 판정]
 * (2026-10-01 실기기 연결 때 열 구성 변경)
 */
export type RawRow = [
  number, number, number,
  number | null, number | null, number | null, number | null,
  string, string, string, string,
  number | null, AlertKind,
]

/** 세트 하나의 원본 기록 (IndexedDB 'raw' 저장소, id = `${sessionId}#${set}`) */
export interface RawChunk {
  id: string
  sessionId: string
  set: number
  rows: RawRow[]
}

// ─── 설정 ───
export type InputSource = 'simulator' | 'serial'

export interface Settings {
  source: InputSource
  targetReps: number // 세트당 목표 (Goal Progress)
  dailyTargetReps: number // 하루 목표 (Daily Progress)
  repMinRangeDeg: number // 판이 바닥에서 이만큼 이상 올라갔다 내려와야 1회
  armGapDeg: number // 판 각도와 하완 기울기의 차이 경고 기준
  armGapHoldMs: number // 이 시간 이상 지속돼야 경고
  upperMoveDeg: number // 기준 자세 대비 상완 움직임 경고 기준
  upperHoldMs: number
  torsoTiltDeg: number // 기준 자세 대비 몸통 기울기 경고 기준
  torsoHoldMs: number
}
