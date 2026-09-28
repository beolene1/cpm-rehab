import { useEffect, useRef } from 'react'
import uPlot from 'uplot'
import 'uplot/dist/uPlot.min.css'

export interface LineSeries {
  label: string
  color: string
  values: (number | null)[]
}

/**
 * uPlot 래퍼. 50Hz × 30초(1500점 × 3줄)도 가볍게 그림.
 * 차트는 처음 한 번만 만들고, 데이터가 바뀌면 setData만 호출.
 */
export function LineChart(props: {
  x: number[]
  series: LineSeries[]
  height: number
  /** 최소 표시 범위. 데이터가 벗어나면 10° 단위로 넓어짐 (판 최대각이 45°든 90°든 잘리지 않게) */
  yRange?: [number, number]
  xFormat?: (v: number) => string
  xWindow?: number // 지정하면 x축을 "최근 N초"로 고정
  xIncrs?: number[] // x축 눈금 간격 후보 (예: 분 단위 [60, 120, 300])
}) {
  const { x, series, height, yRange, xFormat, xWindow, xIncrs } = props
  const boxRef = useRef<HTMLDivElement>(null)
  const plotRef = useRef<uPlot | null>(null)

  // 생성 / 파괴 (series 구성이 바뀔 때만)
  const key = series.map((s) => s.label + s.color).join('|')
  useEffect(() => {
    const el = boxRef.current
    if (!el) return
    const axis = { stroke: '#1D1B20', font: '14px "Inter Variable", sans-serif', grid: { stroke: '#D4D8DE', dash: [6, 6], width: 1 }, ticks: { show: false } }
    const opts: uPlot.Options = {
      width: el.clientWidth,
      height,
      legend: { show: false },
      cursor: { show: false },
      scales: {
        x: { time: false, range: xWindow ? (_u, _min, max) => [max - xWindow, max] : undefined },
        y: {
          range: yRange
            ? (_u, dMin, dMax) => [
                Math.min(yRange[0], Math.floor((dMin ?? yRange[0]) / 10) * 10),
                Math.max(yRange[1], Math.ceil((dMax ?? yRange[1]) / 10) * 10),
              ]
            : undefined,
        },
      },
      axes: [
        { ...axis, grid: { show: false }, incrs: xIncrs, values: xFormat ? (_u, ticks) => ticks.map(xFormat) : undefined },
        { ...axis, values: (_u, ticks) => ticks.map((v) => `${v}°`), size: 48 },
      ],
      series: [{}, ...series.map((s) => ({ label: s.label, stroke: s.color, width: 2, spanGaps: false, points: { show: false } }))],
    }
    const plot = new uPlot(opts, [x, ...series.map((s) => s.values)] as uPlot.AlignedData, el)
    plotRef.current = plot
    const ro = new ResizeObserver(() => plot.setSize({ width: el.clientWidth, height }))
    ro.observe(el)
    return () => {
      ro.disconnect()
      plot.destroy()
      plotRef.current = null
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [key, height])

  // 데이터 갱신
  useEffect(() => {
    plotRef.current?.setData([x, ...series.map((s) => s.values)] as uPlot.AlignedData)
  }, [x, series])

  return <div ref={boxRef} className="chart-box" />
}

export function ChartLegend({ series }: { series: { label: string; color: string }[] }) {
  return (
    <div className="legend">
      {series.map((s) => (
        <span key={s.label}>
          <i style={{ background: s.color }} />
          {s.label}
        </span>
      ))}
    </div>
  )
}
