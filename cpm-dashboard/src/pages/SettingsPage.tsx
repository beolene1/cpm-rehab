// 피그마에 화면이 없어서 최소한의 폼만 둠
import { useEffect, useState } from 'react'
import type { ConnectionState, InputSource, Settings } from '../types'
import { Header, ConnectionBadge } from '../components/Header'
import { SIMULATOR_URL } from '../config'
import { serialSupported } from '../lib/source'
import { SETTING_LIMITS } from '../hooks/useSettings'

type Update = <K extends keyof Settings>(key: K, value: Settings[K]) => void

/**
 * 숫자 입력. 입력 중엔 글자 그대로 두고, 허용 범위 안의 숫자일 때만 설정에 반영.
 * (칸을 비우는 순간 0이 저장돼 목표 횟수 0 → 나눗셈 오류 같은 일을 막음)
 */
function NumberField(props: { label: string; hint?: string; value: number; unit?: string; limits?: [number, number]; onChange: (v: number) => void }) {
  const [min, max] = props.limits ?? [0, Infinity]
  const [text, setText] = useState(String(props.value))
  // Reset to defaults 등 바깥에서 값이 바뀐 경우만 칸을 맞춤 (입력 중인 "1." 같은 글자는 건드리지 않음)
  useEffect(() => setText((t) => (Number(t) === props.value && t.trim() !== '' ? t : String(props.value))), [props.value])
  const n = Number(text)
  const valid = text.trim() !== '' && Number.isFinite(n) && n >= min && n <= max
  return (
    <label className="field">
      <span className="field-label">{props.label}</span>
      <span className="field-input">
        <input
          type="number" value={text} min={min} max={Number.isFinite(max) ? max : undefined} aria-invalid={!valid}
          onChange={(e) => {
            setText(e.target.value)
            const v = Number(e.target.value)
            if (e.target.value.trim() !== '' && Number.isFinite(v) && v >= min && v <= max) props.onChange(v)
          }}
          onBlur={() => !valid && setText(String(props.value))} // 잘못된 값은 칸을 벗어나면 되돌림
        />
        {props.unit && <em>{props.unit}</em>}
      </span>
      {!valid ? <small className="field-error">{min}~{max} 사이 숫자를 입력하세요</small> : props.hint && <small>{props.hint}</small>}
    </label>
  )
}

export function SettingsPage(props: {
  settings: Settings
  update: Update
  reset: () => void
  connection: ConnectionState
  onConnect: () => void
}) {
  const { settings: s, update, reset } = props
  return (
    <>
      <Header title="설정">
        <ConnectionBadge state={props.connection} onConnect={props.onConnect} />
      </Header>

      <div className="settings-grid">
        <section className="card settings-card">
          <h3>운동 목표</h3>
          <NumberField label="세트당 목표" value={s.targetReps} unit="reps" limits={SETTING_LIMITS.targetReps} onChange={(v) => update('targetReps', v)} />
          <NumberField label="하루 목표" value={s.dailyTargetReps} unit="reps" limits={SETTING_LIMITS.dailyTargetReps} onChange={(v) => update('dailyTargetReps', v)} />
          <NumberField
            label="반복 인정 각도" value={s.repMinRangeDeg} unit="°" limits={SETTING_LIMITS.repMinRangeDeg} onChange={(v) => update('repMinRangeDeg', v)}
            hint="판이 바닥에서 이만큼 올라갔다 내려오면 1회. 작은 흔들림은 무시"
          />
        </section>

        <section className="card settings-card">
          <h3>경고 기준</h3>
          <NumberField
            label="팔 불일치: 각도 차이" value={s.armGapDeg} unit="°" limits={SETTING_LIMITS.armGapDeg} onChange={(v) => update('armGapDeg', v)}
            hint="기구 각도와 하완 기울기의 차이"
          />
          <NumberField label="…지속 시간" value={s.armGapHoldMs} unit="ms" limits={SETTING_LIMITS.armGapHoldMs} onChange={(v) => update('armGapHoldMs', v)} />
          <NumberField
            label="상완 움직임" value={s.upperMoveDeg} unit="°" limits={SETTING_LIMITS.upperMoveDeg} onChange={(v) => update('upperMoveDeg', v)}
            hint="기준 자세에서 상완이 움직인 각도"
          />
          <NumberField label="…지속 시간" value={s.upperHoldMs} unit="ms" limits={SETTING_LIMITS.upperHoldMs} onChange={(v) => update('upperHoldMs', v)} />
          <NumberField
            label="몸통 보상: 기울기" value={s.torsoTiltDeg} unit="°" limits={SETTING_LIMITS.torsoTiltDeg} onChange={(v) => update('torsoTiltDeg', v)}
            hint="기준 자세에서 몸통이 기울어진 각도 (방향 무관)"
          />
          <NumberField label="…지속 시간" value={s.torsoHoldMs} unit="ms" limits={SETTING_LIMITS.torsoHoldMs} onChange={(v) => update('torsoHoldMs', v)} />
          <small className="settings-note">임시값 — 실제 기기로 조정하세요</small>
        </section>

        <section className="card settings-card">
          <h3>기기</h3>
          <label className="field">
            <span className="field-label">입력 소스</span>
            <select className="select" value={s.source} onChange={(e) => update('source', e.target.value as InputSource)}>
              <option value="serial">USB 기기 (ESP32)</option>
              <option value="simulator">시뮬레이터 ({SIMULATOR_URL})</option>
            </select>
            {s.source === 'serial' && !serialSupported() ? (
              <small className="field-error">이 브라우저는 USB 연결을 지원하지 않습니다. 데스크톱 Chrome 또는 Edge로 여세요.</small>
            ) : (
              <small>‘기기 연결’을 눌러 ESP32 포트(CP2102)를 고르세요. Arduino 시리얼 모니터는 먼저 닫아야 합니다.</small>
            )}
          </label>
          <small className="settings-note">설정은 이 브라우저에 저장됩니다</small>
          <button className="btn btn-outline" onClick={reset}>
            기본값으로 되돌리기
          </button>
        </section>
      </div>
    </>
  )
}
