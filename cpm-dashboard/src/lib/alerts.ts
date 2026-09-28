import type { AlertKind } from '../types'

/** 배너·알약·링 색과 문구를 한 곳에서 관리 */
export const ALERT_META: Record<AlertKind, { label: string; short: string; color: string; tint: string }> = {
  normal: { label: 'Normal Movement', short: 'Normal', color: '#22C55E', tint: '#BBF0CE' },
  mismatch: { label: 'Arm Not Following', short: 'Arm Not Following', color: '#EF4444', tint: '#F8C4C4' },
  compensation: { label: 'Compensation Movement', short: 'Compensation', color: '#F59E0B', tint: '#FCDDA5' },
  sensor_fault: { label: 'Sensor Error', short: 'Sensor Error', color: '#64748B', tint: '#CBD5E1' },
}
