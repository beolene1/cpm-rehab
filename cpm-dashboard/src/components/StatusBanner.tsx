import { Check, CircleAlert, Crosshair, TriangleAlert, Unplug, X } from 'lucide-react'
import type { AlertKind } from '../types'
import { ALERT_META } from '../lib/alerts'

const ICON = { normal: Check, compensation: TriangleAlert, mismatch: X, sensor_fault: CircleAlert }

const DETAIL: Record<AlertKind, string> = {
  normal: '',
  // 경고 문구 = 환자가 바로 할 행동
  mismatch: 'Relax your arm on the board. Stop if it hurts.',
  compensation: 'Sit upright against the backrest.',
  sensor_fault: 'Check sensor placement and cables',
}

export function StatusBanner({ alert, offline, needsZero }: { alert: AlertKind; offline?: boolean; needsZero?: boolean }) {
  if (offline) {
    return (
      <section className="card status-banner" style={{ background: '#94A3B8' }}>
        <span className="status-icon" style={{ color: '#94A3B8' }}>
          <Unplug size={44} strokeWidth={2.5} />
        </span>
        <h2>Device Not Connected</h2>
        <p>Press “Connect Device” at the top right</p>
      </section>
    )
  }
  // 기준 자세가 없으면 자세 판정을 하지 않음 (센서 이상은 그래도 먼저 보여줌)
  if (needsZero && alert !== 'sensor_fault') {
    return (
      <section className="card status-banner" style={{ background: '#2563EB' }} role="status">
        <span className="status-icon" style={{ color: '#2563EB' }}>
          <Crosshair size={44} strokeWidth={2.5} />
        </span>
        <h2>Calibration Needed</h2>
        <p>Go to Calibration and save the reference position</p>
      </section>
    )
  }
  const meta = ALERT_META[alert]
  const Icon = ICON[alert]
  return (
    <section className="card status-banner" style={{ background: meta.color }} role="status" aria-live="polite">
      <span className="status-icon" style={{ color: meta.color }}>
        <Icon size={48} strokeWidth={3} />
      </span>
      <h2>{meta.label}</h2>
      {DETAIL[alert] && <p>{DETAIL[alert]}</p>}
    </section>
  )
}
