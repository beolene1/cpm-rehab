/**
 * 실시간 그래프용 버퍼. 패킷마다 push (50Hz 원본 해상도), 화면 틱마다 snapshot.
 * x = t_ms / 1000 (기기 시간). 최근 windowSec 초만 유지.
 */
import type { ChartSeries } from '../types'
import type { Angles } from './angles'

const GAP_SEC = 0.3 // 패킷 간격이 이보다 크면 선을 끊음 (끊긴 구간을 직선으로 잇지 않게)

export class ChartBuffer {
  private d: ChartSeries = { t: [], plate: [], arm: [], upper: [], torso: [] }
  private windowSec: number

  constructor(windowSec: number) {
    this.windowSec = windowSec
  }

  push(tSec: number, a: Pick<Angles, 'plate' | 'arm' | 'upper' | 'torso'>) {
    const { d } = this
    const last = d.t.length ? d.t[d.t.length - 1] : null
    if (last != null && tSec - last > GAP_SEC) this.append(last + 0.001, null, null, null, null)
    this.append(tSec, a.plate.deg, a.arm.deg, a.upper?.deg ?? null, a.torso.deg)
  }

  clear() {
    this.d = { t: [], plate: [], arm: [], upper: [], torso: [] }
  }

  /** 오래된 점을 잘라내고 복사본 반환 (uPlot에 넘길 새 배열) */
  snapshot(): ChartSeries {
    const { d } = this
    if (d.t.length) {
      const from = d.t[d.t.length - 1] - this.windowSec - 1 // 왼쪽 끝이 비지 않게 1초 여유
      let i = 0
      while (i < d.t.length && d.t[i] < from) i++
      if (i > 0) for (const k of ['t', 'plate', 'arm', 'upper', 'torso'] as const) d[k].splice(0, i)
    }
    return { t: d.t.slice(), plate: d.plate.slice(), arm: d.arm.slice(), upper: d.upper.slice(), torso: d.torso.slice() }
  }

  private append(t: number, p: number | null, a: number | null, u: number | null, to: number | null) {
    this.d.t.push(t)
    this.d.plate.push(p)
    this.d.arm.push(a)
    this.d.upper.push(u)
    this.d.torso.push(to)
  }
}
