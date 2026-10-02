import { useState } from 'react'
import { Check, PersonStanding } from 'lucide-react'
import type { LiveActions, LiveView, SensorStatus } from '../types'
import { Header, ConnectionBadge } from '../components/Header'
import { fmtDeg } from '../lib/format'

const STATUS_TEXT: Record<SensorStatus, { text: string; color: string }> = {
  OK: { text: '연결됨', color: '#22C55E' },
  WEAK: { text: '자석 신호 약함', color: '#F59E0B' },
  STRONG: { text: '자석 너무 가까움', color: '#F59E0B' },
  NA: { text: '감지 안 됨', color: '#EF4444' },
}

export function CalibrationPage({ live, actions }: { live: LiveView; actions: LiveActions }) {
  const [imgOk, setImgOk] = useState(true)
  const offline = live.connection !== 'connected'
  // 믿을 수 없는 값으로 기준 자세를 잡지 않도록 모든 센서 값이 있을 때만 저장 가능 (판 WEAK는 허용)
  const allOk =
    live.plate.status !== 'NA' && live.arm.status === 'OK' && live.torso.status === 'OK' && (!live.upper || live.upper.status === 'OK')
  const sensors = [
    { name: '기구 (AS5600)', status: live.plate.status },
    { name: '하완 IMU', status: live.arm.status },
    ...(live.upper ? [{ name: '상완 IMU', status: live.upper.status }] : []),
    { name: '몸통 IMU', status: live.torso.status },
  ]
  // IMU 값 = 기준 자세 대비 기울기 → 저장 직후 0° 근처면 정상
  const values = [
    { label: '기구 각도', deg: live.plate.deg, na: live.plate.status === 'NA' },
    { label: '하완 기울기', deg: live.arm.deg, na: live.arm.status === 'NA' },
    ...(live.upper ? [{ label: '상완 움직임', deg: live.upper.deg, na: live.upper.status === 'NA' }] : []),
    { label: '몸통 기울기', deg: live.torso.deg, na: live.torso.status === 'NA' },
  ]

  return (
    <>
      <Header title="캘리브레이션">
        <ConnectionBadge state={live.connection} onConnect={actions.connect} />
      </Header>

      <div className="calib-grid">
        <section className="card calib-body">
          {/* 피그마 몸 그림: public/body-diagram.png 에 넣으면 표시됨. 파일이 없으면 임시 아이콘 */}
          <div className="body-placeholder">
            {imgOk ? (
              <img src="/body-diagram.png" alt="센서 부착 위치" className="body-img" onError={() => setImgOk(false)} />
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
                <em>{offline ? '오프라인' : STATUS_TEXT[s.status].text}</em>
              </li>
            ))}
          </ul>
        </section>

        <div className="calib-values">
          {values.map((v) => (
            <section key={v.label} className="card calib-value">
              <div className="card-label">{v.label}</div>
              <div className="calib-number">{v.na || offline ? '—' : v.deg == null ? '미설정' : fmtDeg(v.deg)}</div>
            </section>
          ))}
        </div>

        <section className="card calib-steps">
          <h3>기준 자세 저장 순서</h3>
          <ol>
            <li>기구 판을 맨 아래로 내립니다.</li>
            <li>등받이에 기대어 바르게 앉습니다.</li>
            <li>상완은 편하게 받친 채 두고, 하완을 판 위에 올립니다.</li>
            <li>움직이지 말고 저장을 누릅니다. 센서를 다시 붙이면 다시 저장하세요.</li>
          </ol>
          <div className="calib-save">
            {live.lastZeroAt && (
              <p className="saved-note">
                <Check size={18} /> {new Date(live.lastZeroAt).toLocaleTimeString('ko-KR')} 저장됨
              </p>
            )}
            {!offline && !allOk && <p className="saved-note is-warn">모든 센서가 연결돼야 저장할 수 있습니다.</p>}
            <button className="btn btn-primary btn-block" onClick={actions.saveZero} disabled={offline || !allOk}>
              기준 자세 저장
            </button>
          </div>
        </section>
      </div>
    </>
  )
}
