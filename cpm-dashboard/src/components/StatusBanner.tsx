import { Check, CircleAlert, Crosshair, Hand, TriangleAlert, Unplug, X } from 'lucide-react'
import type { AlertKind } from '../types'
import { ALERT_META } from '../lib/alerts'

const ICON = { normal: Check, compensation: TriangleAlert, mismatch: X, upper_arm: Hand, sensor_fault: CircleAlert }

const DETAIL: Record<AlertKind, string> = {
  normal: '',
  // 경고 문구 = 환자가 바로 할 행동
  upper_arm: '상완을 몸 옆에 편하게 두세요',
  mismatch: '판 위에서 팔 힘을 빼세요. 아프면 멈추세요',
  compensation: '등받이에 기대어 바르게 앉으세요',
  sensor_fault: '센서 위치와 선 연결을 확인하세요',
}

export function StatusBanner({ alert, offline, needsZero }: { alert: AlertKind; offline?: boolean; needsZero?: boolean }) {
  if (offline) {
    return (
      <section className="card status-banner" style={{ background: '#94A3B8' }}>
        <span className="status-icon" style={{ color: '#94A3B8' }}>
          <Unplug size={44} strokeWidth={2.5} />
        </span>
        <h2>기기가 연결되지 않았습니다</h2>
        <p>오른쪽 위 ‘기기 연결’을 누르세요</p>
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
        <h2>기준 자세 저장 필요</h2>
        <p>캘리브레이션 화면에서 기준 자세를 저장하세요</p>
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
