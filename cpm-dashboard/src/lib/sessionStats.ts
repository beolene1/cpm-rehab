import type { SessionRecord } from '../types'

/** Exercise History 상단 카드용 요약. 실데이터로 바뀌어도 그대로 씀 */
export function summarizeSession(s: SessionRecord | undefined) {
  if (!s || s.rounds.length === 0) {
    return { totalMs: 0, totalReps: 0, avgMaxDeg: null as number | null, maxDeg: null as number | null }
  }
  const totalMs = s.rounds.reduce((a, r) => a + r.durationMs, 0)
  const totalReps = s.rounds.reduce((a, r) => a + r.reps, 0)
  // 가정: "Average Angle" = 세트별 최대 각도의 평균 (팀 확인 필요)
  const avgMaxDeg = s.rounds.reduce((a, r) => a + r.maxDeg, 0) / s.rounds.length
  const maxDeg = Math.max(...s.rounds.map((r) => r.maxDeg))
  return { totalMs, totalReps, avgMaxDeg, maxDeg }
}

/** 같은 날짜 세션들의 반복 합계 */
export function repsOnSameDay(sessions: SessionRecord[], ref: number): number {
  const day = new Date(ref).toDateString()
  return sessions
    .filter((s) => new Date(s.startedAt).toDateString() === day)
    .reduce((a, s) => a + s.rounds.reduce((b, r) => b + r.reps, 0), 0)
}
