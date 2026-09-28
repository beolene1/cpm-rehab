/**
 * 세션 기록 저장소 (브라우저 IndexedDB). 서버 없음 — 이 노트북·이 브라우저에만 저장됨.
 *   sessions : 세션 요약 (세트·반복·경고, History 그래프용 1초 샘플)
 *   raw      : 세트별 원본 10Hz 기록 (CSV 내보낼 때만 읽음)
 * 실패해도(시크릿 창 등) 앱은 계속 동작.
 */
import type { RawChunk, SessionRecord } from '../types'

const DB = 'cpm-dashboard'
const VERSION = 2 // v1 → v2: 기록 형식 변경. 예전 테스트 기록은 지움

let dbp: Promise<IDBDatabase> | null = null
function open(): Promise<IDBDatabase> {
  dbp ??= new Promise((resolve, reject) => {
    const req = indexedDB.open(DB, VERSION)
    req.onupgradeneeded = () => {
      const db = req.result
      for (const name of Array.from(db.objectStoreNames)) db.deleteObjectStore(name)
      db.createObjectStore('sessions', { keyPath: 'id' })
      db.createObjectStore('raw', { keyPath: 'id' }).createIndex('sessionId', 'sessionId')
    }
    req.onsuccess = () => resolve(req.result)
    req.onerror = () => {
      dbp = null
      reject(req.error)
    }
  })
  return dbp
}

function done(t: IDBTransaction) {
  return new Promise<void>((resolve, reject) => {
    t.oncomplete = () => resolve()
    t.onerror = t.onabort = () => reject(t.error)
  })
}
function result<T>(req: IDBRequest<T>) {
  return new Promise<T>((resolve, reject) => {
    req.onsuccess = () => resolve(req.result)
    req.onerror = () => reject(req.error)
  })
}

/** 최신순 */
export async function listSessions(): Promise<SessionRecord[]> {
  try {
    const db = await open()
    const all = await result<SessionRecord[]>(db.transaction('sessions').objectStore('sessions').getAll())
    return all.sort((a, b) => b.startedAt - a.startedAt)
  } catch (e) {
    console.warn('[sessionStore] read failed', e)
    return []
  }
}

/** 세트가 끝날 때: 세션 요약(덮어쓰기) + 그 세트의 원본을 한 트랜잭션으로 */
export async function saveSet(session: SessionRecord, raw: RawChunk): Promise<void> {
  try {
    const db = await open()
    const t = db.transaction(['sessions', 'raw'], 'readwrite')
    t.objectStore('sessions').put(session)
    t.objectStore('raw').put(raw)
    await done(t)
  } catch (e) {
    console.warn('[sessionStore] save failed', e)
  }
}

/** 세션의 원본 기록 (세트 순서대로) */
export async function readRaw(sessionId: string): Promise<RawChunk[]> {
  try {
    const db = await open()
    const all = await result<RawChunk[]>(db.transaction('raw').objectStore('raw').index('sessionId').getAll(sessionId))
    return all.sort((a, b) => a.set - b.set)
  } catch (e) {
    console.warn('[sessionStore] raw read failed', e)
    return []
  }
}
