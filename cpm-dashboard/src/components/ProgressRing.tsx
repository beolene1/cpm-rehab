import type { ReactNode } from 'react'

/** 피그마 Goal Progress / Daily Progress 링: 회색 트랙 + 색 호 + 안쪽 옅은 파이 */
export function ProgressRing(props: { ratio: number; color: string; tint: string; size?: number; children?: ReactNode }) {
  const { color, tint, size = 190, children } = props
  const ratio = Math.min(1, Math.max(0, props.ratio))
  const stroke = 18
  const r = (size - stroke) / 2
  const c = 2 * Math.PI * r
  const inner = r - stroke / 2 // 안쪽 원 반지름
  const pieR = inner / 2 // stroke-width = inner 로 그리면 파이 모양
  const pieC = 2 * Math.PI * pieR
  const mid = size / 2
  return (
    <div className="ring" style={{ width: size, height: size }}>
      <svg width={size} height={size} viewBox={`0 0 ${size} ${size}`}>
        <g transform={`rotate(-90 ${mid} ${mid})`}>
          <circle cx={mid} cy={mid} r={r} fill="none" stroke="#D9D9D9" strokeWidth={stroke} />
          <circle cx={mid} cy={mid} r={inner} fill="#EFEFEF" />
          <circle
            cx={mid} cy={mid} r={pieR} fill="none" stroke={tint} strokeWidth={inner}
            strokeDasharray={`${pieC * ratio} ${pieC}`}
          />
          <circle
            cx={mid} cy={mid} r={r} fill="none" stroke={color} strokeWidth={stroke}
            strokeDasharray={`${c * ratio} ${c}`} strokeLinecap="butt"
          />
        </g>
      </svg>
      <div className="ring-center">{children}</div>
    </div>
  )
}
