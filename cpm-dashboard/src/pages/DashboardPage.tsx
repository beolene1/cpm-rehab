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

const LINE = { plate: '#2563EB', arm: '#22C55E', upper: '#8B5CF6', torso: '#F59E0B' }

export function DashboardPage({ live, actions, settings }: { live: LiveView; actions: LiveActions; settings: Settings }) {
  const offline = live.connection !== 'connected'
  const ringMeta = offline ? { color: '#94A3B8', tint: '#E2E8F0' } : ALERT_META[live.alert]
  const { set } = live

  const hasUpper = live.upper != null
  const series = useMemo(
    () => [
      { label: '기구', color: LINE.plate, values: live.chart.plate },
      { label: '하완', color: LINE.arm, values: live.chart.arm },
      ...(hasUpper ? [{ label: '상완', color: LINE.upper, values: live.chart.upper }] : []),
      { label: '몸통', color: LINE.torso, values: live.chart.torso },
    ],
    [live.chart, hasUpper],
  )

  return (
    <>
      <Header title="재활 운동 대시보드">
        {/* 끊겨도 진행 중인 세트는 끝낼 수 있게 */}
        {(!offline || set.running) &&
          (set.running ? (
            <button className="btn btn-danger-outline" onClick={actions.stopSet}>
              <Square size={18} fill="currentColor" /> 세트 종료
            </button>
          ) : (
            <button className="btn btn-primary" onClick={actions.startSet}>
              <Play size={18} fill="currentColor" /> 세트 시작
            </button>
          ))}
        <ConnectionBadge state={live.connection} onConnect={actions.connect} />
      </Header>

      <div className="dash-grid">
        <div className={`row ${live.upper ? 'row-4' : 'row-3'}`}>
          <AngleCard label="기구 각도" deg={live.plate.deg} status={live.plate.status} icon={<BoardAngleIcon label={set.maxDeg == null ? "" : fmtDeg(set.maxDeg)} />} />
          <AngleCard
            label="하완 기울기" deg={live.arm.deg} status={live.arm.status} icon={<ArmIcon />}
            tone={live.armAlert === 'warning' ? 'warning-red' : 'none'}
          />
          {live.upper && (
            <AngleCard
              label="상완 움직임" deg={live.upper.deg} status={live.upper.status} icon={<ArmIcon />}
              tone={live.upperAlert === 'warning' ? 'warning-purple' : 'none'}
            />
          )}
          <AngleCard
            label="몸통 기울기" deg={live.torso.deg} status={live.torso.status} icon={<TorsoIcon />}
            tone={live.torsoAlert === 'warning' ? 'warning-orange' : 'none'}
          />
        </div>

        <div className="row row-banner">
          <StatusBanner alert={live.alert} offline={offline} needsZero={live.lastZeroAt == null} />
          <section className="card goal-card">
            <h3>목표 진행률</h3>
            <ProgressRing ratio={set.reps / settings.targetReps} color={ringMeta.color} tint={ringMeta.tint} size={172}>
              <strong>
                {set.reps}/{settings.targetReps}
              </strong>
              <span>reps</span>
            </ProgressRing>
          </section>
        </div>

        <div className="row row-4">
          <StatCard label="반복 횟수" value={set.reps} suffix={`/ ${settings.targetReps} Reps`} />
          <StatCard label="운동 시간" value={fmtDuration(set.elapsedMs, true)} />
          <StatCard label="최대 각도" value={fmtDeg(set.maxDeg)} />
          <StatCard label="최소 각도" value={fmtDeg(set.minDeg)} />
        </div>

        {/* 피그마에 없음 — 요구사항(최근 30초 실시간 그래프)으로 추가 */}
        <section className="card chart-card">
          <div className="chart-card-head">
            <h3>실시간 각도 (최근 {LIVE_CHART_WINDOW_SEC}초)</h3>
            <ChartLegend series={series} />
          </div>
          {live.chart.t.length > 0 ? (
            <LineChart
              x={live.chart.t} series={series} height={240} yRange={[-10, 50]}
              xWindow={LIVE_CHART_WINDOW_SEC} xFormat={(v) => `${Math.round(v)}s`}
            />
          ) : (
            <div className="chart-empty">데이터 없음 — 기기를 연결하세요</div>
          )}
        </section>
      </div>
    </>
  )
}