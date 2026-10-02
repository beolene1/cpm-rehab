import type { AlertKind } from '../types'

/** 배너·알약·링 색과 문구를 한 곳에서 관리 */
export const ALERT_META: Record<AlertKind, { label: string; short: string; color: string; tint: string }> = {
  normal: { label: '정상 운동', short: '정상', color: '#22C55E', tint: '#BBF0CE' },
  upper_arm: { label: '상완 움직임 감지', short: '상완 움직임', color: '#8B5CF6', tint: '#DDD3FC' },
  mismatch: { label: '팔이 판을 따라가지 않음', short: '팔 불일치', color: '#EF4444', tint: '#F8C4C4' },
  compensation: { label: '몸통 보상 동작', short: '몸통 보상', color: '#F59E0B', tint: '#FCDDA5' },
  sensor_fault: { label: '센서 오류', short: '센서 오류', color: '#64748B', tint: '#CBD5E1' },
}
