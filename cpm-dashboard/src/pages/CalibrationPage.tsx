import { useState } from 'react'
import { Check, PersonStanding } from 'lucide-react'
import type { LiveActions, LiveView, SensorStatus } from '../types'
import { Header, ConnectionBadge } from '../components/Header'
import { fmtDeg } from '../lib/format'

const STATUS_TEXT: Record<SensorStatus, { text: string; color: string }> = {
  OK: { text: 'Connected', color: '#22C55E' },
  WEAK: { text: 'Weak signal', color: '#F59E0B' },
  STRONG: { text: 'Too close', color: '#F59E0B' },
  NA: { text: 'Not detected', color: '#EF4444' },
}

export function CalibrationPage({ live, actions }: { live: LiveView; actions: LiveActions }) {
  const [imgOk, setImgOk] = useState(true)
  const offline = live.connection !== 'connected'
  // 믿을 수 없는 값으로 기준 자세를 잡지 않도록 세 센서가 모두 OK일 때만 저장 가능
  const allOk = live.plate.status === 'OK' && live.arm.status === 'OK' && live.torso.status === 'OK'
  const sensors = [
    { name: 'AS5600', status: live.plate.status },
    { name: 'Upper Arm IMU', status: live.arm.status },
    { name: 'Torso IMU', status: live.torso.status },
  ]
  const values = [
    { label: 'Rehabilitation Board Angle', deg: live.plate.deg, na: live.plate.status === 'NA' },
    { label: 'Upper Arm Angle', deg: live.arm.deg, na: live.arm.status === 'NA' },
    { label: 'Torso Tilt', deg: live.torso.deg, na: live.torso.status === 'NA' },
  ]

  return (
    <>
      <Header title="Calibration & Setup">
        <ConnectionBadge state={live.connection} onConnect={actions.connect} />
      </Header>

      <div className="calib-grid">
        <section className="card calib-body">
          {/* 피그마 몸 그림: public/body-diagram.png 에 넣으면 표시됨. 파일이 없으면 임시 아이콘 */}
          <div className="body-placeholder">
            {imgOk ? (
              <img src="/body-diagram.png" alt="Sensor placement" className="body-img" onError={() => setImgOk(false)} />
            ) : (
              <>
                <PersonStanding size={200} strokeWidth={0.8} />
                <small>Add public/body-diagram.png</small>
              </>
            )}
          </div>
          <ul className="sensor-list">
            {sensors.map((s) => (
              <li key={s.name}>
                <i style={{ background: offline ? '#CBD5E1' : STATUS_TEXT[s.status].color }} />
                <span>{s.name}</span>
                <em>{offline ? 'Offline' : STATUS_TEXT[s.status].text}</em>
              </li>
            ))}
          </ul>
        </section>

        <div className="calib-values">
          {values.map((v) => (
            <section key={v.label} className="card calib-value">
              <div className="card-label">{v.label}</div>
              <div className="calib-number">{v.na || offline ? '—' : fmtDeg(v.deg)}</div>
            </section>
          ))}
        </div>

        <section className="card calib-steps">
          <h3>Step-by-Step Instructions</h3>
          <ol>
            <li>Sit upright with your back against the backrest.</li>
            <li>Rest your arm on the board, straight out in front at shoulder height.</li>
            <li>Relax and hold still, then press save.</li>
          </ol>
          <div className="calib-save">
            {live.lastZeroAt && (
              <p className="saved-note">
                <Check size={18} /> Saved at {new Date(live.lastZeroAt).toLocaleTimeString()}
              </p>
            )}
            {!offline && !allOk && <p className="saved-note is-warn">All three sensors must be connected to save.</p>}
            <button className="btn btn-primary btn-block" onClick={actions.saveZero} disabled={offline || !allOk}>
              Save Reference Position
            </button>
          </div>
        </section>
      </div>
    </>
  )
}
