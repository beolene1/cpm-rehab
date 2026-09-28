import { useEffect, useState } from 'react'
import type { Settings } from '../types'
import { DEFAULT_SETTINGS } from '../config'

const KEY = 'cpm.settings.v1'

/** 숫자 설정의 허용 범위. 범위를 벗어난 저장값은 기본값으로 */
export const SETTING_LIMITS: Partial<Record<keyof Settings, [number, number]>> = {
  targetReps: [1, 500],
  dailyTargetReps: [1, 5000],
  repMinRangeDeg: [2, 90],
  armGapDeg: [1, 90],
  armGapHoldMs: [0, 10_000],
  torsoTiltDeg: [1, 90],
  torsoHoldMs: [0, 10_000],
}
const CHOICES: Partial<Record<keyof Settings, readonly string[]>> = {
  source: ['simulator'], // TODO: SerialSource 구현 후 'serial' 추가
  armAxis: ['pitch', 'roll', 'yaw'],
}

/** 저장된 값 중 올바른 것만 기본값 위에 덮음 (항목이 새로 생기거나 없어져도 안전) */
function sanitize(raw: unknown): Settings {
  const out: Settings = { ...DEFAULT_SETTINGS }
  if (!raw || typeof raw !== 'object') return out
  const r = raw as Record<string, unknown>
  for (const k of Object.keys(DEFAULT_SETTINGS) as (keyof Settings)[]) {
    const v = r[k]
    const lim = SETTING_LIMITS[k]
    const choices = CHOICES[k]
    if (lim && typeof v === 'number' && Number.isFinite(v) && v >= lim[0] && v <= lim[1]) (out as unknown as Record<string, unknown>)[k] = v
    else if (choices && typeof v === 'string' && choices.includes(v)) (out as unknown as Record<string, unknown>)[k] = v
  }
  return out
}

function load(): Settings {
  try {
    return sanitize(JSON.parse(localStorage.getItem(KEY) ?? 'null'))
  } catch {
    return { ...DEFAULT_SETTINGS }
  }
}

/** 설정. 바뀔 때마다 localStorage에 저장 → 새로고침해도 유지 */
export function useSettings() {
  const [settings, setSettings] = useState<Settings>(load)
  useEffect(() => {
    try {
      localStorage.setItem(KEY, JSON.stringify(settings))
    } catch {
      /* 저장 실패해도 이번 접속에선 동작 */
    }
  }, [settings])
  const update = <K extends keyof Settings>(key: K, value: Settings[K]) => setSettings((s) => ({ ...s, [key]: value }))
  const reset = () => setSettings({ ...DEFAULT_SETTINGS })
  return { settings, update, reset }
}
