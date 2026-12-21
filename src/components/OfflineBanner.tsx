import { useEffect, useState } from 'react'
import { flushQueue, isOffline, pendingCount, QUEUE_EVENT } from '../lib/offline'

export function OfflineBanner() {
  const [offline, setOffline] = useState(isOffline)
  const [pending, setPending] = useState(0)
  const [note, setNote] = useState<string | null>(null)

  useEffect(() => {
    let cancelled = false

    async function refresh() {
      if (cancelled) return
      setOffline(isOffline())
      setPending(await pendingCount())
    }

    async function sync() {
      if (isOffline()) {
        await refresh()
        return
      }
      const result = await flushQueue()
      if (cancelled) return
      setOffline(false)
      setPending(result.pending)
      if (result.synced > 0 && result.pending === 0) setNote('Se subieron los entrenamientos guardados sin conexión.')
      else if (result.error) setNote('Todavía no se pudieron subir los entrenamientos guardados.')
    }

    void refresh()
    void sync()
    window.addEventListener('online', sync)
    window.addEventListener('offline', refresh)
    window.addEventListener(QUEUE_EVENT, refresh)
    return () => {
      cancelled = true
      window.removeEventListener('online', sync)
      window.removeEventListener('offline', refresh)
      window.removeEventListener(QUEUE_EVENT, refresh)
    }
  }, [])

  if (!offline && pending === 0 && !note) return null

  return (
    <p className={offline || pending > 0 ? 'offline-banner' : 'ok notice'}>
      {offline
        ? 'Sin conexión. Podés seguir anotando: se guarda en este celular.'
        : pending > 0
          ? 'Hay entrenamientos guardados que todavía no se subieron.'
          : note}
    </p>
  )
}
