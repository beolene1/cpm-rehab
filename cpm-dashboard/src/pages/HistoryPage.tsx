import { useMemo } from 'react'
import { Download } from 'lucide-react'
import type { AlertSummary, ConnectionState, Issue, SessionRecord, Settings } from '../types'
import { Header, ConnectionBadge } from '../components/Header'
import { StatCard } from '../components/Cards'
import { ProgressRing } from '../components/ProgressRing'
import { LineChart } from '../components/LineChart'
import { useSessionHistory } from '../hooks/useSessionHistory'
import { summarizeSession, repsOnSameDay } from '../lib/sessionStats'
import { ALERT_META } from '../lib/alerts'
import { alertsCsv, downloadCsv, rawCsv, repsCsv, type CsvKind } from '../lib/csv'
import { readRaw } from '../lib/sessionStore'
import { fmtDateTime, fmtDeg, fmtDuration } from '../lib/format'

const ISSUE_ORDER: Issue[] = ['upper_arm', 'mismatch', 'compensation', 'sensor_fault']

/** 세트 Status: 경고 종류별 "횟수 · 총 시간". 없으면 Normal */
function AlertPills({ alerts }: { alerts: AlertSummary }) {
  const items = ISSUE_ORDER.filter((k) => alerts[k])
  if (!items.length) {
    const m = ALERT_META.normal
    return <span className="pill" style={{ color: m.color, borderColor: m.color }}>{m.short}</span>
  }
  return (
    <span className="pills">
      {items.map((k) => {
        const m = ALERT_META[k]
        const a = alerts[k]!
        return (
          <span key={k} className="pill" style={{ color: m.color, borderColor: m.color }} title={`${m.label}: ${a.count}회, 총 ${Math.round(a.ms / 1000)}초`}>
            {m.short} ×{a.count} · {Math.max(1, Math.round(a.ms / 1000))}초
          </span>
        )
      })}
    </span>
  )
}

const EXPORTS: { kind: CsvKind; label: string; hint: string }[] = [
  { kind: 'reps', label: '반복별', hint: '1회당 1줄: 최고 각도, 팔 불일치, 상완, 몸통 기울기' },
  { kind: 'alerts', label: '경고별', hint: '경고 1건당 1줄: 시각, 지속 시간, 최대값' },
  { kind: 'raw', label: 'Raw data (10 Hz)', hint: '모든 각도와 판정 — 경고 기준 조정용' },
]

async function exportCsv(s: SessionRecord, kind: CsvKind) {
  const text = kind === 'reps' ? repsCsv(s) : kind === 'alerts' ? alertsCsv(s) : rawCsv(await readRaw(s.id))
  downloadCsv(s, kind, text)
}

export function HistoryPage(props: { settings: Settings; connection: ConnectionState; onConnect: () => void; current: SessionRecord | null }) {
  const { settings, connection, onConnect, current } = props
  const { sessions, selected, select, loaded } = useSessionHistory(current) // 세트가 끝나 저장되면 다시 읽음
  const sum = summarizeSession(selected)
  const dayReps = selected ? repsOnSameDay(sessions, selected.startedAt) : 0
  const dayRatio = dayReps / settings.dailyTargetReps

  const series = useMemo(
    () => [{ label: '기구', color: '#2563EB', values: selected?.angleSeries.deg ?? [] }],
    [selected],
  )

  return (
    <>
      <Header title="운동 기록" compact>
        {/* 피그마에 없음 — 세션 선택 + CSV 내보내기 */}
        <select className="select" value={selected?.id ?? ''} onChange={(e) => select(e.target.value)} aria-label="세션" disabled={!sessions.length}>
          {!sessions.length && <option value="">기록 없음</option>}
          {sessions.map((s) => (
            <option key={s.id} value={s.id}>
              {fmtDateTime(s.startedAt)}
            </option>
          ))}
        </select>
        {selected ? (
          <details className="export-menu">
            <summary className="btn btn-outline">
              <Download size={18} /> CSV 내보내기
            </summary>
            <div className="export-menu-list">
              {EXPORTS.map((e) => (
                <button
                  key={e.kind}
                  onClick={(ev) => {
                    ;(ev.currentTarget.closest('details') as HTMLDetailsElement).open = false
                    void exportCsv(selected, e.kind)
                  }}
                >
                  <b>{e.label}</b>
                  <small>{e.hint}</small>
                </button>
              ))}
            </div>
          </details>
        ) : (
          <button className="btn btn-outline" disabled>
            <Download size={18} /> CSV 내보내기
          </button>
        )}
        <ConnectionBadge state={connection} onConnect={onConnect} />
      </Header>

      {loaded && !sessions.length && (
        <p className="history-empty">아직 기록이 없습니다. 대시보드에서 세트를 끝내면(세트 시작 → 세트 종료) 여기에 나타납니다.</p>
      )}
      <div className="dash-grid">
        <div className="row row-4">
          <StatCard label="총 운동 시간" value={fmtDuration(sum.totalMs)} />
          <StatCard label="총 반복 횟수" value={sum.totalReps} suffix="Reps" />
          <StatCard label="평균 각도" value={fmtDeg(sum.avgMaxDeg)} />
          <StatCard label="최대 각도" value={fmtDeg(sum.maxDeg)} />
        </div>

        <div className="row row-history">
          <section className="card chart-card">
            <h3>시간별 기구 각도</h3>
            <LineChart
              x={selected?.angleSeries.t ?? []} series={series} height={175} yRange={[0, 45]} xIncrs={[60, 120, 300, 600]}
              xFormat={(v) => (v === 0 ? '0' : `${Math.round(v / 60)}분`)}
            />
          </section>
          <section className="card goal-card goal-card--left">
            <h3>오늘 목표</h3>
            <ProgressRing ratio={dayRatio} color="#2563EB" tint="#C3D3F8" size={150}>
              <strong>{Math.round(dayRatio * 100)}%</strong>
              <span>
                {dayReps}/{settings.dailyTargetReps} reps
              </span>
            </ProgressRing>
          </section>
        </div>

        <section className="card table-card">
          <h3>세트별 기록</h3>
          <table className="table">
            <thead>
              <tr>
                <th>세트</th>
                <th>Reps</th>
                <th>최대 각도</th>
                <th>운동 시간</th>
                <th>상태</th>
              </tr>
            </thead>
            <tbody>
              {selected?.rounds.map((r) => (
                <tr key={r.index}>
                  <td>{r.index}세트</td>
                  <td>{r.reps}</td>
                  <td>{fmtDeg(r.maxDeg)}</td>
                  <td>{fmtDuration(r.durationMs)}</td>
                  <td>
                    <AlertPills alerts={r.alerts} />
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </section>
      </div>
    </>
  )
}