/**
 * CSV 내보내기 3종 (엑셀에서 바로 열리게 BOM 포함)
 *   reps   : 반복 1회당 1행 — 회차별 가동 범위·판-하완 차이·상완 움직임·몸통 기울기·경고
 *   alerts : 경고 1건당 1행 — 종류, 시작 시각, 지속시간, 그때 판 각도, 최대값
 *   raw    : 10Hz 원본 — 경고 기준 재조정(실기기 튜닝)용
 * 시각: time = 벽시계(웹 기록), t_s = 세션 시작 후 초
 */
import type { RawChunk, SessionRecord } from '../types'
import { fmtDateTime } from './format'

type Cell = string | number | null | undefined

const pad = (n: number, w = 2) => String(n).padStart(w, '0')
/** 2026-09-28 14:03:22.4 */
function clock(ms: number) {
  const d = new Date(ms)
  return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())} ${pad(d.getHours())}:${pad(d.getMinutes())}:${pad(d.getSeconds())}.${Math.floor(d.getMilliseconds() / 100)}`
}
const sec = (ms: number) => (ms / 1000).toFixed(1)

function toCsv(header: string[], rows: Cell[][]) {
  return [header, ...rows].map((r) => r.map((c) => (c == null ? '' : String(c))).join(',')).join('\n')
}

export function repsCsv(s: SessionRecord) {
  return toCsv(
    ['set', 'rep', 'time', 't_s', 'duration_s', 'peak_deg', 'max_forearm_gap_deg', 'max_upper_arm_move_deg', 'max_torso_tilt_deg', 'alerts'],
    s.reps.map((r) => [
      r.set, r.rep, clock(r.startedAt), sec(r.startedAt - s.startedAt), sec(r.durationMs),
      r.peakDeg, r.maxArmGap, r.maxUpperMove, r.maxTorsoTilt, r.issues.join(' '),
    ]),
  )
}

export function alertsCsv(s: SessionRecord) {
  return toCsv(
    ['set', 'alert', 'start_time', 't_s', 'duration_s', 'board_deg_at_start', 'peak_deg'],
    s.alerts.map((a) => [a.set, a.kind, clock(a.startedAt), sec(a.startedAt - s.startedAt), sec(a.durationMs), a.plateDeg, a.peak]),
  )
}

export const RAW_COLUMNS = [
  't_s', 'set', 'device_t_ms', 'board_deg', 'forearm_deg', 'upper_arm_deg', 'torso_tilt_deg',
  'board_status', 'forearm_status', 'upper_arm_status', 'torso_status', 'forearm_gap_deg', 'judgement',
]
export function rawCsv(chunks: RawChunk[]) {
  return toCsv(RAW_COLUMNS, chunks.flatMap((c) => c.rows))
}

export type CsvKind = 'reps' | 'alerts' | 'raw'

export function downloadCsv(s: SessionRecord, kind: CsvKind, text: string) {
  const blob = new Blob(['﻿' + text], { type: 'text/csv;charset=utf-8' })
  const url = URL.createObjectURL(blob)
  const a = document.createElement('a')
  a.href = url
  a.download = `session_${fmtDateTime(s.startedAt).replace(/[: ]/g, '-')}_${kind}.csv`
  a.click()
  URL.revokeObjectURL(url)
}
