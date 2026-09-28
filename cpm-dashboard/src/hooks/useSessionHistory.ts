import { useEffect, useState } from 'react'
import type { SessionRecord } from '../types'
import { listSessions } from '../lib/sessionStore'

/**
 * IndexedDB에 저장된 세션 목록 (최신순).
 * refreshKey가 바뀌면(세트가 끝나 저장되면) 다시 읽음.
 */
export function useSessionHistory(refreshKey: unknown) {
  const [sessions, setSessions] = useState<SessionRecord[]>([])
  const [selectedId, setSelectedId] = useState<string>('')
  const [loaded, setLoaded] = useState(false)

  useEffect(() => {
    let alive = true
    listSessions().then((list) => {
      if (!alive) return
      setSessions(list)
      setLoaded(true)
    })
    return () => {
      alive = false
    }
  }, [refreshKey])

  // 선택한 세션이 없거나 사라졌으면 가장 최근 세션
  const selected = sessions.find((s) => s.id === selectedId) ?? sessions[0]
  return { sessions, selected, select: setSelectedId, loaded }
}
