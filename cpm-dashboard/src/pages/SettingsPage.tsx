// 피그마에 화면이 없어서 최소한의 폼만 둠
import { useEffect, useState } from 'react'
import type { ArmAxis, ConnectionState, InputSource, Settings } from '../types'
import { Header, ConnectionBadge } from '../components/Header'
import { SIMULATOR_URL } from '../config'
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
      {!valid ? <small className="field-error">Enter a number between {min} and {max}</small> : props.hint && <small>{props.hint}</small>}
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
      <Header title="Settings">
        <ConnectionBadge state={props.connection} onConnect={props.onConnect} />
      </Header>

      <div className="settings-grid">
        <section className="card settings-card">
          <h3>Exercise Goal</h3>
          <NumberField label="Target reps per set" value={s.targetReps} unit="reps" limits={SETTING_LIMITS.targetReps} onChange={(v) => update('targetReps', v)} />
          <NumberField label="Daily target reps" value={s.dailyTargetReps} unit="reps" limits={SETTING_LIMITS.dailyTargetReps} onChange={(v) => update('dailyTargetReps', v)} />
          <NumberField
            label="Count a rep after the board rises" value={s.repMinRangeDeg} unit="°" limits={SETTING_LIMITS.repMinRangeDeg} onChange={(v) => update('repMinRangeDeg', v)}
            hint="From the bottom, then returns. Smaller movements are ignored"
          />
        </section>

        <section className="card settings-card">
          <h3>Alert Thresholds</h3>
          <NumberField
            label="Arm not following: gap" value={s.armGapDeg} unit="°" limits={SETTING_LIMITS.armGapDeg} onChange={(v) => update('armGapDeg', v)}
            hint="Change from the calibrated board–arm gap"
          />
          <NumberField label="…lasting at least" value={s.armGapHoldMs} unit="ms" limits={SETTING_LIMITS.armGapHoldMs} onChange={(v) => update('armGapHoldMs', v)} />
          <NumberField
            label="Compensation: torso tilt" value={s.torsoTiltDeg} unit="°" limits={SETTING_LIMITS.torsoTiltDeg} onChange={(v) => update('torsoTiltDeg', v)}
            hint="Forward/back or sideways, from the reference posture"
          />
          <NumberField label="…lasting at least" value={s.torsoHoldMs} unit="ms" limits={SETTING_LIMITS.torsoHoldMs} onChange={(v) => update('torsoHoldMs', v)} />
          <small className="settings-note">Temporary values — retune with the real device</small>
        </section>

        <section className="card settings-card">
          <h3>Device</h3>
          <label className="field">
            <span className="field-label">Input source</span>
            <select className="select" value={s.source} onChange={(e) => update('source', e.target.value as InputSource)}>
              <option value="simulator">Simulator ({SIMULATOR_URL})</option>
              <option value="serial" disabled>USB Serial (Chrome / Edge) — not yet</option>
            </select>
          </label>
          <label className="field">
            <span className="field-label">Upper arm axis</span>
            <select className="select" value={s.armAxis} onChange={(e) => update('armAxis', e.target.value as ArmAxis)}>
              <option value="pitch">pitch</option>
              <option value="roll">roll</option>
              <option value="yaw">yaw</option>
            </select>
            <small>Confirm after attaching the IMU to the arm</small>
          </label>
          <small className="settings-note">Settings are saved in this browser</small>
          <button className="btn btn-outline" onClick={reset}>
            Reset to defaults
          </button>
        </section>
      </div>
    </>
  )
}
