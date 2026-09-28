import { Clock, FoldHorizontal, LayoutDashboard, Settings } from 'lucide-react'

export type PageKey = 'dashboard' | 'history' | 'calibration' | 'settings'

const ITEMS: { key: PageKey; label: string; Icon: typeof Clock }[] = [
  { key: 'dashboard', label: '대시보드', Icon: LayoutDashboard },
  { key: 'history', label: '운동 기록', Icon: Clock },
  { key: 'calibration', label: '캘리브레이션', Icon: FoldHorizontal },
  { key: 'settings', label: '설정', Icon: Settings },
]

export function Sidebar({ page, onChange }: { page: PageKey; onChange: (p: PageKey) => void }) {
  return (
    <nav className="sidebar">
      {ITEMS.map(({ key, label, Icon }) => (
        <button
          key={key}
          className={`nav-item ${page === key ? 'is-active' : ''}`}
          onClick={() => onChange(key)}
          aria-current={page === key ? 'page' : undefined}
        >
          <Icon size={24} strokeWidth={2} />
          <span>{label}</span>
        </button>
      ))}
    </nav>
  )
}
