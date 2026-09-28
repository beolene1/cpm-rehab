// 피그마 아이콘을 export 하기 전까지 쓰는 임시 아이콘.
// 교체 방법: 피그마에서 아이콘 선택 → Export SVG → src/assets/ 에 넣고 여기서 import.
import { BicepsFlexed, PersonStanding } from 'lucide-react'

export function BoardAngleIcon({ label = '45°' }: { label?: string }) {
  return (
    <svg width="76" height="64" viewBox="0 0 76 64" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round">
      <rect x="4" y="52" width="68" height="6" rx="3" />
      <line x1="8" y1="52" x2="52" y2="14" strokeWidth="3" />
      <path d="M30 52 A22 22 0 0 0 25 38" />
      <text x="50" y="12" fontSize="14" fill="currentColor" stroke="none" fontFamily="inherit">{label}</text>
    </svg>
  )
}

export const ArmIcon = () => <BicepsFlexed size={68} strokeWidth={1.3} />
export const TorsoIcon = () => <PersonStanding size={68} strokeWidth={1.3} />
