/** 각도 표시. null이면 대시 */
export function fmtDeg(v: number | null | undefined): string {
  return v == null || Number.isNaN(v) ? '—' : `${Math.round(v)}°`
}

/** ms → "m:ss" (pad=true면 "mm:ss") */
export function fmtDuration(ms: number, pad = false): string {
  const total = Math.max(0, Math.floor(ms / 1000))
  const m = Math.floor(total / 60)
  const s = total % 60
  return `${pad ? String(m).padStart(2, '0') : m}:${String(s).padStart(2, '0')}`
}

export function fmtDateTime(epochMs: number): string {
  const d = new Date(epochMs)
  const p = (n: number) => String(n).padStart(2, '0')
  return `${d.getFullYear()}-${p(d.getMonth() + 1)}-${p(d.getDate())} ${p(d.getHours())}:${p(d.getMinutes())}`
}
