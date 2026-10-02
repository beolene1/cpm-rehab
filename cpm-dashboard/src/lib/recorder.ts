/**
 * 세션 기록기. 패킷마다 onSample()을 부르면 세트·반복·경고·원본 기록을 만든다.
 * React와 무관한 순수 클래스 (useLiveData가 ref로 들고 있음).
 *
 * - 세트: startSet() ~ stopSet(). stopSet()이 저장할 세션 + 원본 기록을 돌려줌.
 * - 세션: 첫 세트, 마지막 세트 종료 후 SESSION_GAP_MS 경과, 기기 리셋(resetSession) 시 새로 시작.
 * - 반복: RepCounter가 1회를 끝낼 때마다 RepRecord 1개. 그 사이의 최대 판-팔 차이·몸통 기울기·경고를 모음.
 * - 경고: 판정이 normal이 아닌 값으로 바뀐 순간 시작, 다른 값으로 바뀐 순간 끝 → AlertEvent.
 * - 원본: RAW_SAMPLE_MS 간격으로 각도·상태·판정을 RawRow로.
 */
import type { AlertEvent, AlertKind, AlertSummary, Issue, RawChunk, RawRow, RepRecord, RoundRecord, SessionRecord, SetState } from '../types'
import type { Angles } from './angles'
import { RepCounter } from './repCounter'
import { RAW_SAMPLE_MS, SESSION_GAP_MS, SESSION_SAMPLE_MS } from '../config'

export interface Sample {
  recvAt: number
  tMs: number
  angles: Angles
  alert: AlertKind
  armGap: number | null // 영점 전이면 null로 넘길 것
  upperMove: number | null
  torsoTilt: number | null
}

interface SetAcc {
  running: boolean
  startedAt: number
  endedAt: number | null
  reps: number
  maxDeg: number | null
  minDeg: number | null
}

const r1 = (v: number | null) => (v == null ? null : Math.round(v * 10) / 10)
const max = (a: number | null, b: number | null) => (b == null ? a : a == null ? b : Math.max(a, b))

export class SessionRecorder {
  session: SessionRecord | null = null
  set: SetAcc = { running: false, startedAt: 0, endedAt: null, reps: 0, maxDeg: null, minDeg: null }

  private lastEndAt = 0
  private counter: RepCounter
  private setReps: RepRecord[] = []
  private setAlerts: AlertEvent[] = []
  private repWin = { startedAt: 0, maxGap: null as number | null, maxUpper: null as number | null, maxTilt: null as number | null, issues: new Set<Issue>() }
  private open: { kind: Issue; startedAt: number; plateDeg: number | null; peak: number | null } | null = null
  private raw: RawRow[] = []
  private lastRawAt = 0
  private lastSeriesAt = 0

  constructor(repMinRangeDeg: number) {
    this.counter = new RepCounter(repMinRangeDeg)
  }

  setRepMinRange(deg: number) {
    this.counter = new RepCounter(deg)
  }

  get setIndex() {
    return (this.session?.rounds.length ?? 0) + 1
  }

  view(now: number): SetState {
    const a = this.set
    return { running: a.running, reps: a.reps, elapsedMs: a.startedAt ? (a.endedAt ?? now) - a.startedAt : 0, maxDeg: a.maxDeg, minDeg: a.minDeg }
  }

  startSet(now: number) {
    if (this.set.running) return
    if (!this.session || now - this.lastEndAt > SESSION_GAP_MS) {
      this.session = { id: `s-${now}`, startedAt: now, rounds: [], reps: [], alerts: [], angleSeries: { t: [], deg: [] } }
    } else if (this.session.angleSeries.t.length) {
      // 세트 사이 쉬는 구간은 그래프에서 선을 끊음
      this.session.angleSeries.t.push((now - this.session.startedAt) / 1000)
      this.session.angleSeries.deg.push(null)
    }
    this.counter.reset()
    this.set = { running: true, startedAt: now, endedAt: null, reps: 0, maxDeg: null, minDeg: null }
    this.setReps = []
    this.setAlerts = []
    this.repWin = { startedAt: now, maxGap: null, maxUpper: null, maxTilt: null, issues: new Set() }
    this.open = null
    this.raw = []
    this.lastRawAt = 0
    this.lastSeriesAt = 0
  }

  onSample(s: Sample) {
    const st = this.set
    const sess = this.session
    if (!st.running || !sess) return
    const { angles, alert, recvAt } = s
    // 판 WEAK/STRONG(자석 거리)도 값은 나오므로 기록·반복 계산에 씀
    const plateOk = angles.plate.status !== 'NA' && angles.plate.deg != null
    const deg = plateOk ? angles.plate.deg : null

    // 경고 이벤트
    if (this.open && this.open.kind !== alert) this.closeAlert(recvAt)
    if (alert !== 'normal') {
      if (!this.open) this.open = { kind: alert, startedAt: recvAt, plateDeg: deg, peak: null }
      if (alert === 'mismatch') this.open.peak = max(this.open.peak, s.armGap)
      if (alert === 'upper_arm') this.open.peak = max(this.open.peak, s.upperMove)
      if (alert === 'compensation') this.open.peak = max(this.open.peak, s.torsoTilt)
      this.repWin.issues.add(alert)
    }

    // 반복 구간 집계
    this.repWin.maxGap = max(this.repWin.maxGap, s.armGap)
    this.repWin.maxUpper = max(this.repWin.maxUpper, s.upperMove)
    this.repWin.maxTilt = max(this.repWin.maxTilt, s.torsoTilt)

    // 세트 최대/최소 + 반복
    if (deg != null) {
      st.maxDeg = max(st.maxDeg, deg)
      st.minDeg = st.minDeg == null ? deg : Math.min(st.minDeg, deg)
      const peak = this.counter.push(deg)
      if (peak != null) {
        st.reps++
        this.setReps.push({
          set: this.setIndex,
          rep: st.reps,
          startedAt: this.repWin.startedAt,
          durationMs: recvAt - this.repWin.startedAt,
          peakDeg: r1(peak)!,
          maxArmGap: r1(this.repWin.maxGap),
          maxUpperMove: r1(this.repWin.maxUpper),
          maxTorsoTilt: r1(this.repWin.maxTilt),
          issues: [...this.repWin.issues],
        })
        this.repWin = { startedAt: recvAt, maxGap: null, maxUpper: null, maxTilt: null, issues: new Set() }
      }
    }

    // History 그래프용 1초 샘플
    if (recvAt - this.lastSeriesAt >= SESSION_SAMPLE_MS) {
      this.lastSeriesAt = recvAt
      sess.angleSeries.t.push((recvAt - sess.startedAt) / 1000)
      sess.angleSeries.deg.push(r1(deg))
    }

    // 원본 10Hz
    if (recvAt - this.lastRawAt >= RAW_SAMPLE_MS) {
      this.lastRawAt = recvAt
      this.raw.push([
        Math.round(recvAt - sess.startedAt) / 1000, this.setIndex, s.tMs,
        r1(angles.plate.deg), r1(angles.arm.deg), r1(angles.upper?.deg ?? null), r1(angles.torso.deg),
        angles.plate.status, angles.arm.status, angles.upper?.status ?? '', angles.torso.status,
        r1(s.armGap), alert,
      ])
    }
  }

  /** 세트 종료. 저장할 게 있으면 { session, raw } 반환 (데이터 없는 세트는 null) */
  stopSet(now: number): { session: SessionRecord; raw: RawChunk } | null {
    const st = this.set
    const sess = this.session
    if (!st.running || !sess) return null
    if (this.open) this.closeAlert(now)
    this.set = { ...st, running: false, endedAt: now }
    this.lastEndAt = now
    if (st.maxDeg == null) return null // 판 데이터가 하나도 없던 세트는 기록 안 함

    const index = this.setIndex
    const round: RoundRecord = {
      index,
      startedAt: st.startedAt,
      reps: st.reps,
      maxDeg: r1(st.maxDeg)!,
      minDeg: r1(st.minDeg ?? st.maxDeg)!,
      durationMs: now - st.startedAt,
      alerts: summarize(this.setAlerts),
    }
    this.session = {
      ...sess,
      rounds: [...sess.rounds, round],
      reps: [...sess.reps, ...this.setReps],
      alerts: [...sess.alerts, ...this.setAlerts],
    }
    const raw: RawChunk = { id: `${sess.id}#${index}`, sessionId: sess.id, set: index, rows: this.raw }
    this.raw = []
    return { session: this.session, raw }
  }

  /** 기기 리셋: 진행 중 세트를 끝내고 다음 세트부터 새 세션 */
  resetSession(now: number) {
    const saved = this.stopSet(now)
    this.session = null
    return saved
  }

  private closeAlert(now: number) {
    const o = this.open!
    this.setAlerts.push({
      set: this.setIndex,
      kind: o.kind,
      startedAt: o.startedAt,
      durationMs: now - o.startedAt,
      plateDeg: r1(o.plateDeg),
      peak: r1(o.peak),
    })
    this.open = null
  }
}

export function summarize(events: AlertEvent[]): AlertSummary {
  const out: AlertSummary = {}
  for (const e of events) {
    const x = (out[e.kind] ??= { count: 0, ms: 0 })
    x.count++
    x.ms += e.durationMs
  }
  return out
}
