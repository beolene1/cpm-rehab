import { useEffect, useRef, useState } from 'react'
import type { AlertKind, ChartSeries, ConnectionState, LiveActions, LiveView, Packet, SessionRecord, Settings } from '../types'
import { WebSocketSource, type LinkState, type PacketSource } from '../lib/source'
import { LIVE_CHART_WINDOW_SEC, SIMULATOR_URL, UI_TICK_MS, STALE_MS, RECONNECT_GRACE_MS, MANUAL_CONNECT_MS } from '../config'
import { loadZero, makeZero, packetToAngles, storeZero, type Angles, type Zero } from '../lib/angles'
import { ChartBuffer } from '../lib/chartBuffer'
import { createJudge } from '../lib/judge'
import { SessionRecorder } from '../lib/recorder'
import { saveSet } from '../lib/sessionStore'

/** 개발 확인용 수신 통계 (DevStats에 표시) */
export interface LiveStats {
  link: LinkState
  packets: number
  hz: number
  lastSeq: number | null
  dropped: number // seq 건너뜀 합계
  resets: number // seq/t_ms가 되돌아간 횟수 (기기 리셋)
  last: Packet | null
  armGap: number | null
  torsoTilt: number | null
}

/**
 * 연결 상태 판단 (전송 계층이 열려 있어도 패킷이 안 오면 연결로 보지 않음)
 *   connected    : 최근 STALE_MS 안에 패킷 수신
 *   reconnecting : 데이터가 끊긴 지 RECONNECT_GRACE_MS 이내 (케이블 흔들림, ESP32 리셋 등)
 *                  또는 사용자가 Connect를 눌러 시도 중
 *   disconnected : 그 외 → Connect Device 버튼 표시. (시뮬레이터는 뒤에서 계속 자동 재시도)
 */
function connectionOf(now: number, lastAt: number, manualUntil: number): ConnectionState {
  const since = now - lastAt
  if (lastAt > 0 && since < STALE_MS) return 'connected'
  if ((lastAt > 0 && since < RECONNECT_GRACE_MS) || now < manualUntil) return 'reconnecting'
  return 'disconnected'
}

const OFFLINE: Pick<LiveView, 'plate' | 'arm' | 'torso' | 'alert' | 'armAlert' | 'torsoAlert' | 'chart'> = {
  plate: { deg: null, status: 'NA' },
  arm: { deg: null, status: 'NA' },
  torso: { deg: null, status: 'NA' },
  alert: 'normal',
  armAlert: 'none',
  torsoAlert: 'none',
  chart: { t: [], plate: [], arm: [], torso: [] },
}

interface Snapshot {
  p: Packet
  at: number
  angles: Angles
  alert: AlertKind
  armGap: number | null
  torsoTilt: number | null
}

/**
 * 대시보드·캘리브레이션 화면이 쓰는 실시간 데이터.
 * 패킷 → LiveView 변환은 이 훅 안에서만. 컴포넌트는 LiveView만 봄.
 *
 * [완료] 1) 입력단·파싱  2) 각도 3개  3) 연결 상태  4) 실시간 그래프  5) 영점·경고  6) 반복·세트  7) 세션 저장
 * [다음] SerialSource
 *
 * 세트·세션·반복·경고·원본 기록은 lib/recorder.ts. End Set 때 IndexedDB에 저장.
 * 끊겨도 세트는 계속(시간 흐름), 기기 리셋이 오면 자동 종료 + 다음 세트부터 새 세션.
 */
export function useLiveData(settings: Settings): [LiveView, LiveActions, LiveStats, SessionRecord | null] {
  const [link, setLink] = useState<LinkState>('closed')
  const [manualUntil, setManualUntil] = useState(0)
  const [zero, setZero] = useState<Zero | null>(loadZero)
  const srcRef = useRef<PacketSource | null>(null)
  const chartBuf = useRef(new ChartBuffer(LIVE_CHART_WINDOW_SEC))

  // 패킷 콜백(50Hz)에서 최신 설정·영점·판정기를 쓰기 위한 ref
  const settingsRef = useRef(settings)
  const zeroRef = useRef(zero)
  const judgeRef = useRef(createJudge(settings))
  const recRef = useRef(new SessionRecorder(settings.repMinRangeDeg))
  const [session, setSession] = useState<SessionRecord | null>(null) // 마지막으로 저장된 세션 (History 갱신용)
  useEffect(() => {
    settingsRef.current = settings
    judgeRef.current = createJudge(settings) // 기준값이 바뀌면 지속시간 타이머도 새로
  }, [settings])
  useEffect(() => {
    recRef.current.setRepMinRange(settings.repMinRangeDeg)
  }, [settings.repMinRangeDeg])

  const persist = (saved: ReturnType<SessionRecorder['stopSet']>) => {
    if (!saved) return
    setSession(saved.session)
    void saveSet(saved.session, saved.raw)
  }
  const startSet = () => recRef.current.startSet(Date.now())
  const stopSet = () => persist(recRef.current.stopSet(Date.now()))
  const persistRef = useRef(persist)
  persistRef.current = persist
  useEffect(() => {
    zeroRef.current = zero
    judgeRef.current = createJudge(settingsRef.current) // 영점이 바뀌면 판정 새로 시작
  }, [zero])

  // 50Hz 패킷은 ref에 쌓고, 화면 갱신은 타이머로 묶어서 (패킷마다 렌더 X)
  const acc = useRef({ packets: 0, lastSeq: null as number | null, lastTMs: null as number | null, dropped: 0, resets: 0, snap: null as Snapshot | null })

  // 입력단 연결
  useEffect(() => {
    let src: PacketSource | null = null
    if (settings.source === 'simulator') src = new WebSocketSource(SIMULATOR_URL)
    // TODO: settings.source === 'serial' → SerialSource (Web Serial, 버튼 클릭 필요)
    srcRef.current = src
    if (!src) return

    src.start({
      onLink: setLink,
      onPacket: (p, recvAt) => {
        const a = acc.current
        if (a.lastSeq != null && a.lastTMs != null) {
          if (p.seq < a.lastSeq || p.t_ms < a.lastTMs) {
            a.resets++ // 기기 리셋 → 새 세션 (세트 처리는 6단계)
            chartBuf.current.clear() // x축(t_ms)이 0부터 다시 시작하므로
            judgeRef.current = createJudge(settingsRef.current) // 지속시간 타이머도 t_ms 기준
            persistRef.current(recRef.current.resetSession(recvAt)) // 기기 리셋 = 새 세션 → 진행 중 세트는 끝내고 저장
          } else if (p.seq > a.lastSeq + 1) a.dropped += p.seq - a.lastSeq - 1
        }
        a.packets++
        a.lastSeq = p.seq
        a.lastTMs = p.t_ms

        const angles = packetToAngles(p, settingsRef.current, zeroRef.current)
        const j = judgeRef.current({
          tMs: p.t_ms,
          plateStatus: p.plate.status,
          armStatus: p.arm.status,
          torsoStatus: p.torso.status,
          plateDeg: angles.plate.deg,
          armDeg: angles.arm.deg,
          torsoPitch: angles.torsoPitch,
          torsoRoll: angles.torsoRoll,
        })
        // 영점 전에는 센서 이상만 알리고 자세 판정은 하지 않음 (기준 자세 없이는 의미 없음)
        const alert: AlertKind = zeroRef.current || j.alert === 'sensor_fault' ? j.alert : 'normal'
        a.snap = { p, at: recvAt, angles, alert, armGap: j.armGap, torsoTilt: j.torsoTilt }

        // 기록 (세트 진행 중일 때만 쌓임). 영점 전의 차이·기울기 값은 의미 없으므로 기록 안 함
        const zeroed = zeroRef.current != null
        recRef.current.onSample({
          recvAt, tMs: p.t_ms, angles, alert,
          armGap: zeroed ? j.armGap : null,
          torsoTilt: zeroed ? j.torsoTilt : null,
        })
        chartBuf.current.push(p.t_ms / 1000, angles)
      },
    })
    return () => {
      src?.stop()
      srcRef.current = null
    }
  }, [settings.source])

  // 화면 갱신 틱: 최신 스냅샷 + 그래프 + 현재 시각(연결 상태 판단용)
  const [snap, setSnap] = useState<Snapshot | null>(null)
  const [chart, setChart] = useState<ChartSeries>({ t: [], plate: [], arm: [], torso: [] })
  const [now, setNow] = useState(() => Date.now())
  useEffect(() => {
    let shown: Snapshot | null = null
    const id = setInterval(() => {
      const s = acc.current.snap
      if (s && s !== shown) {
        shown = s
        setSnap(s)
        setChart(chartBuf.current.snapshot())
      }
      setNow(Date.now())
    }, UI_TICK_MS)
    return () => clearInterval(id)
  }, [])

  // 수신 통계 (2Hz)
  const [stats, setStats] = useState<LiveStats>({ link: 'closed', packets: 0, hz: 0, lastSeq: null, dropped: 0, resets: 0, last: null, armGap: null, torsoTilt: null })
  useEffect(() => {
    let prev = acc.current.packets
    let prevAt = performance.now()
    const id = setInterval(() => {
      const a = acc.current
      const t = performance.now()
      const hz = ((a.packets - prev) * 1000) / (t - prevAt)
      prev = a.packets
      prevAt = t
      setStats({
        link, hz, packets: a.packets, lastSeq: a.lastSeq, dropped: a.dropped, resets: a.resets,
        last: a.snap?.p ?? null, armGap: a.snap?.armGap ?? null, torsoTilt: a.snap?.torsoTilt ?? null,
      })
    }, 500)
    return () => clearInterval(id)
  }, [link])

  const connection = connectionOf(now, snap?.at ?? 0, manualUntil)
  const lastZeroAt = zero?.at ?? null
  const set = recRef.current.view(now)
  const view: LiveView =
    connection === 'connected' && snap
      ? {
          plate: snap.angles.plate,
          arm: snap.angles.arm,
          torso: snap.angles.torso,
          alert: snap.alert,
          armAlert: snap.alert === 'mismatch' ? 'warning' : 'none',
          torsoAlert: snap.alert === 'compensation' ? 'warning' : 'none',
          connection,
          chart,
          set,
          lastZeroAt,
        }
      : { ...OFFLINE, connection, set, lastZeroAt }

  const actions: LiveActions = {
    connect: () => {
      setManualUntil(Date.now() + MANUAL_CONNECT_MS)
      srcRef.current?.retryNow()
    },
    startSet,
    stopSet,
    saveZero: () => {
      const p = acc.current.snap?.p
      const z = p ? makeZero(p) : null
      if (!z) return // 버튼은 세 센서가 모두 OK일 때만 활성화됨
      storeZero(z)
      zeroRef.current = z // 다음 패킷부터 바로 적용
      setZero(z)
    },
  }

  return [view, actions, stats, session]
}
