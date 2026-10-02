// 개발 모드(npm run dev)에서만 보이는 수신 통계 패널
import type { LiveStats } from '../hooks/useLiveData'
import type { RoundRecord } from '../types'

export function DevStats({ stats, rounds }: { stats: LiveStats; rounds: RoundRecord[] }) {
  const p = stats.last
  return (
    <div className="dev-switcher">
      <div className="dev-stats">
        link <b>{stats.link}</b> · {stats.hz.toFixed(0)} Hz · pkts {stats.packets} · seq {stats.lastSeq ?? '-'} · drop {stats.dropped} · reset {stats.resets} · gap {stats.armGap?.toFixed(1) ?? '-'} · upper {stats.upperMove?.toFixed(1) ?? '-'} · tilt {stats.torsoTilt?.toFixed(1) ?? '-'}
        {p && (
          <>
            <br />
            plate {p.plate.status} raw {p.plate.raw_deg?.toFixed(1) ?? 'null'} · forearm {p.arm.status} · upper {p.upper ? p.upper.status : 'n/a'} · torso {p.torso.status}
            {p.fix && <> · fw fix {p.fix[0]}/{p.fix[1]}</>}
          </>
        )}
        {rounds.length > 0 && (
          <>
            <br />
            sets: {rounds.map((r) => `#${r.index} ${r.reps}reps ${r.minDeg.toFixed(0)}~${r.maxDeg.toFixed(0)}° ${Object.entries(r.alerts).map(([k, v]) => `${k}×${v!.count}`).join(',') || 'normal'}`).join(' | ')}
          </>
        )}
      </div>
    </div>
  )
}
