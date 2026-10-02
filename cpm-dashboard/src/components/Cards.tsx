import type { ReactNode } from 'react'
import { fmtDeg } from '../lib/format'
import type { SensorStatus } from '../types'

type Tone = 'none' | 'warning-orange' | 'warning-red' | 'warning-purple'

/** 상단 각도 카드 (Rehabilitation Angle / Upper Arm Angle / Torso Tilt) */
export function AngleCard(props: {
  label: string
  deg: number | null
  status: SensorStatus
  icon?: ReactNode
  tone?: Tone
}) {
  const { label, deg, status, icon, tone = 'none' } = props
  const na = status === 'NA'
  const weak = status === 'WEAK' || status === 'STRONG'
  return (
    <section className={`card angle-card tone-${tone} ${na ? 'is-na' : ''}`}>
      <div className="card-label">{label}</div>
      <div className="angle-card-body">
        <span className="angle-value">{na ? '—' : fmtDeg(deg)}</span>
        <span className="angle-icon" aria-hidden>
          {icon}
        </span>
      </div>
      {tone !== 'none' && <span className="tone-dot" aria-hidden />}
      {(na || weak) && <span className="sensor-tag">{na ? '신호 없음' : status === 'WEAK' ? '자석 신호 약함' : '자석 너무 가까움'}</span>}
    </section>
  )
}

/** 하단 숫자 카드 (Repetition Count, Exercise Time ...) */
export function StatCard({ label, value, suffix }: { label: string; value: ReactNode; suffix?: ReactNode }) {
  return (
    <section className="card stat-card">
      <div className="card-label">{label}</div>
      <div className="stat-value">
        {value}
        {suffix && <span className="stat-suffix">{suffix}</span>}
      </div>
    </section>
  )
}
