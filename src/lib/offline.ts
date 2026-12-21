import { supabase } from './supabase'

const DB_NAME = 'metodo-bona-offline'
const DB_VERSION = 1
export const QUEUE_EVENT = 'metodo-bona-queue'

function notifyQueue() {
  if (typeof window !== 'undefined') window.dispatchEvent(new Event(QUEUE_EVENT))
}

export type SetDraftMap = Record<string, { load: string; reps: string; effort: string; notes: string }[]>

type QueueItem = {
  id: string
  createdAt: string
  kind: 'wellness' | 'workout' | 'sets' | 'complete' | 'after-workout'
  payload: Record<string, unknown>
}

function openDb() {
  return new Promise<IDBDatabase>((resolve, reject) => {
    const request = indexedDB.open(DB_NAME, DB_VERSION)
    request.onupgradeneeded = () => {
      const db = request.result
      if (!db.objectStoreNames.contains('cache')) db.createObjectStore('cache')
      if (!db.objectStoreNames.contains('queue')) db.createObjectStore('queue', { keyPath: 'id' })
    }
    request.onsuccess = () => resolve(request.result)
    request.onerror = () => reject(request.error)
  })
}

function requestToPromise<T>(request: IDBRequest<T>) {
  return new Promise<T>((resolve, reject) => {
    request.onsuccess = () => resolve(request.result)
    request.onerror = () => reject(request.error)
  })
}

export function isOffline() {
  return typeof navigator !== 'undefined' && navigator.onLine === false
}

export async function cacheSet(key: string, value: unknown) {
  const db = await openDb()
  await requestToPromise(db.transaction('cache', 'readwrite').objectStore('cache').put(value, key))
  db.close()
}

export async function cacheGet<T>(key: string) {
  const db = await openDb()
  const value = await requestToPromise(db.transaction('cache', 'readonly').objectStore('cache').get(key))
  db.close()
  return (value as T | undefined) ?? null
}

export async function enqueue(item: Omit<QueueItem, 'id' | 'createdAt'>) {
  const db = await openDb()
  const row: QueueItem = { ...item, id: crypto.randomUUID(), createdAt: new Date().toISOString() }
  await requestToPromise(db.transaction('queue', 'readwrite').objectStore('queue').put(row))
  db.close()
  notifyQueue()
}

async function readQueue() {
  const db = await openDb()
  const rows = await requestToPromise(db.transaction('queue', 'readonly').objectStore('queue').getAll())
  db.close()
  return (rows as QueueItem[]).sort((a, b) => a.createdAt.localeCompare(b.createdAt))
}

async function removeQueue(id: string) {
  const db = await openDb()
  await requestToPromise(db.transaction('queue', 'readwrite').objectStore('queue').delete(id))
  db.close()
}

export async function pendingCount() {
  return (await readQueue()).length
}

function duplicate(message: string | undefined) {
  return Boolean(message && /duplicate|already exists/i.test(message))
}

export async function flushQueue() {
  if (!supabase || isOffline()) {
    const pending = await pendingCount()
    notifyQueue()
    return { synced: 0, pending }
  }
  const items = await readQueue()
  let synced = 0
  for (const item of items) {
    let errorMessage: string | null = null
    if (item.kind === 'wellness') {
      const { error } = await supabase.from('wellness_checks').insert(item.payload)
      errorMessage = error?.message || null
    } else if (item.kind === 'workout') {
      const { error } = await supabase.from('workout_logs').insert(item.payload)
      errorMessage = error?.message || null
    } else if (item.kind === 'sets') {
      const { error } = await supabase.from('set_logs').insert(item.payload.rows as Record<string, unknown>[])
      errorMessage = error?.message || null
    } else if (item.kind === 'complete') {
      const { error } = await supabase
        .from('workout_logs')
        .update({
          completed_at: item.payload.completed_at,
          felt: item.payload.felt,
          notes: item.payload.notes,
        })
        .eq('id', item.payload.id as string)
      errorMessage = error?.message || null
    } else if (item.kind === 'after-workout') {
      const { error } = await supabase.rpc('open_after_workout_surveys')
      errorMessage = error?.message || null
    }
    if (errorMessage && !duplicate(errorMessage)) {
      const pending = await pendingCount()
      notifyQueue()
      return { synced, pending, error: errorMessage }
    }
    await removeQueue(item.id)
    synced += 1
  }
  const pending = await pendingCount()
  notifyQueue()
  return { synced, pending }
}

export async function mergeCache<T extends Record<string, unknown>>(key: string, patch: Partial<T>, fallback: T) {
  const current = (await cacheGet<T>(key)) || fallback
  const next = { ...current, ...patch }
  await cacheSet(key, next)
  return next
}

export async function saveSessionCache(dayId: string, value: unknown) {
  await cacheSet(`session:${dayId}`, value)
}

export async function readSessionCache<T>(dayId: string) {
  return cacheGet<T>(`session:${dayId}`)
}

export async function saveDraft(workoutId: string, value: unknown) {
  await cacheSet(`draft:${workoutId}`, value)
}

export async function readDraft<T>(workoutId: string) {
  return cacheGet<T>(`draft:${workoutId}`)
}
