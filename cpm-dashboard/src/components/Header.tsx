import type { ReactNode } from 'react'
import { Cable, RefreshCw, Unplug } from 'lucide-react'
import type { ConnectionState } from '../types'

const CONN = {
  connected: { label: '기기 연결됨', cls: 'is-ok', Icon: Cable },
  reconnecting: { label: '재연결 중…', cls: 'is-warn', Icon: RefreshCw },
  disconnected: { label: '연결 끊김', cls: 'is-off', Icon: Unplug },
} as const

/** 피그마의 "Wi-Fi Connected" 자리. USB 시리얼 연결 상태 + 연결 버튼 */
export function ConnectionBadge({ state, onConnect }: { state: ConnectionState; onConnect: () => void }) {
  const { label, cls, Icon } = CONN[state]
  return (
    <div className="conn">
      <span className={`conn-badge ${cls}`}>
        <Icon size={22} className={state === 'reconnecting' ? 'spin' : undefined} />
        {label}
      </span>
      {state === 'disconnected' && (
        <button className="btn btn-primary" onClick={onConnect}>
          기기 연결
        </button>
      )}
    </div>
  )
}

export function Header({ title, compact, children }: { title: string; compact?: boolean; children?: ReactNode }) {
  return (
    <header className={`page-header ${compact ? 'compact' : ''}`}>
      <h1>{title}</h1>
      <div className="page-header-actions">{children}</div>
    </header>
  )
}
