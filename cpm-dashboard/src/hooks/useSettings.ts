import { useEffect, useState } from 'react'
import type { Settings } from '../types'
import { DEFAULT_SETTINGS } from '../config'

// v4 (2026-10-01 실기기 튜닝 2차): 경고 기준값 기본이 바뀌어서, 이전 저장값에서는 목표·입력 소스만 가져옴
const KEY = 'cpm.settings.v4'
const OLD_KEYS = ['cpm.settings.v3', 'cpm.settings.v2', 'cpm.settings.v1']
const CARRY: (keyof Settings)[] = ['source', 'targetReps', 'dailyTargetReps', 'repMinRangeDeg']

/** 숫자 설정의 허용 범위. 범위를 벗어난 저장값은 기본값으로 */
export const SETTING_LIMITS: Partial<Record<keyof Settings, [number, number]>> = {
  targetReps: [1, 500],
  dailyTargetReps: [1, 5000],
  repMinRangeDeg: [2, 90],
  armGapDeg: [1, 90],
  armGapHoldMs: [0, 10_000],
  upperMoveDeg: [1, 90],
  upperHoldMs: [0, 10_000],
  torsoTiltDeg: [1, 90],
  torsoHoldMs: [0, 10_000],
}
const CHOICES: Partial<Record<keyof Settings, readonly string[]>> = {
  source: ['simulator', 'serial'],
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
    const cur = localStorage.getItem(KEY)
    if (cur) return sanitize(JSON.parse(cur))
    const out: Settings = { ...DEFAULT_SETTINGS }
    for (const k of OLD_KEYS) {
      const raw = localStorage.getItem(k)
      if (!raw) continue
      const old = sanitize(JSON.parse(raw))
      for (const c of CARRY) (out as unknown as Record<string, unknown>)[c] = old[c]
      if (k === 'cpm.settings.v1') out.source = DEFAULT_SETTINGS.source // v1 시절엔 시뮬레이터뿐이었음
      break
    }
    return out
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
