import { useMemo } from 'react'
import { Play, Square } from 'lucide-react'
import type { LiveActions, LiveView, Settings } from '../types'
import { Header, ConnectionBadge } from '../components/Header'
import { AngleCard, StatCard } from '../components/Cards'
import { StatusBanner } from '../components/StatusBanner'
import { ProgressRing } from '../components/ProgressRing'
import { ChartLegend, LineChart } from '../components/LineChart'
import { ArmIcon, BoardAngleIcon, TorsoIcon } from '../components/Icons'
import { ALERT_META } from '../lib/alerts'
import { fmtDeg, fmtDuration } from '../lib/format'
import { LIVE_CHART_WINDOW_SEC } from '../config'

const LINE = { plate: '#2563EB', arm: '#22C55E', torso: '#F59E0B' }

export function DashboardPage({ live, actions, settings }: { live: LiveView; actions: LiveActions; settings: Settings }) {
  const offline = live.connection !== 'connected'
  const ringMeta = offline ? { color: '#94A3B8', tint: '#E2E8F0' } : ALERT_META[live.alert]
  const { set } = live

  const series = useMemo(
    () => [
      { label: 'Board', color: LINE.plate, values: live.chart.plate },
      { label: 'Upper Arm', color: LINE.arm, values: live.chart.arm },
      { label: 'Torso', color: LINE.torso, values: live.chart.torso },
    ],
    [live.chart],
  )

  return (
    <>
      <Header title="Rehabilitation Exercise Dashboard">
        {/* 끊겨도 진행 중인 세트는 끝낼 수 있게 */}
        {(!offline || set.running) &&
          (set.running ? (
            <button className="btn btn-danger-outline" onClick={actions.stopSet}>
              <Square size={18} fill="currentColor" /> End Set
            </button>
          ) : (
            <button className="btn btn-primary" onClick={actions.startSet}>
              <Play size={18} fill="currentColor" /> Start Set
            </button>
          ))}
        <ConnectionBadge state={live.connection} onConnect={actions.connect} />
      </Header>

      <div className="dash-grid">
        <div className="row row-3">
          <AngleCard label="Rehabilitation Angle" deg={live.plate.deg} status={live.plate.status} icon={<BoardAngleIcon label={set.maxDeg == null ? "" : fmtDeg(set.maxDeg)} />} />
          <AngleCard
            label="Upper Arm Angle" deg={live.arm.deg} status={live.arm.status} icon={<ArmIcon />}
            tone={live.armAlert === 'warning' ? 'warning-red' : 'none'}
          />
          <AngleCard
            label="Torso Tilt" deg={live.torso.deg} status={live.torso.status} icon={<TorsoIcon />}
            tone={live.torsoAlert === 'warning' ? 'warning-orange' : 'none'}
          />
        </div>

        <div className="row row-banner">
          <StatusBanner alert={live.alert} offline={offline} needsZero={live.lastZeroAt == null} />
          <section className="card goal-card">
            <h3>Goal Progress</h3>
            <ProgressRing ratio={set.reps / settings.targetReps} color={ringMeta.color} tint={ringMeta.tint} size={172}>
              <strong>
                {set.reps}/{settings.targetReps}
              </strong>
              <span>reps</span>
            </ProgressRing>
          </section>
        </div>

        <div className="row row-4">
          <StatCard label="Repetition Count" value={set.reps} suffix={`/ ${settings.targetReps} Reps`} />
          <StatCard label="Exercise Time" value={fmtDuration(set.elapsedMs, true)} />
          <StatCard label="Maximum Angle" value={fmtDeg(set.maxDeg)} />
          <StatCard label="Minimum Angle" value={fmtDeg(set.minDeg)} />
        </div>

        {/* 피그마에 없음 — 요구사항(최근 30초 실시간 그래프)으로 추가 */}
        <section className="card chart-card">
          <div className="chart-card-head">
            <h3>Live Angles (last {LIVE_CHART_WINDOW_SEC}s)</h3>
            <ChartLegend series={series} />
          </div>
          {live.chart.t.length > 0 ? (
            <LineChart
              x={live.chart.t} series={series} height={240} yRange={[-10, 50]}
              xWindow={LIVE_CHART_WINDOW_SEC} xFormat={(v) => `${Math.round(v)}s`}
            />
          ) : (
            <div className="chart-empty">No data — connect the device</div>
          )}
        </section>
      </div>
    </>
  )
}