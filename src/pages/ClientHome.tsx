import { useEffect, useState } from 'react'
import { Link } from 'react-router-dom'
import { supabase } from '../lib/supabase'
import { useAuth } from '../lib/auth'
import { dayLabel } from '../lib/days'
import { cacheGet, isOffline, mergeCache } from '../lib/offline'
import type { Routine, RoutineDay } from '../lib/types'
import { Phrase } from '../components/Phrase'
import { ClientFiles, useOpenPayments } from './OpsPages'

type HomeCache = {
  nextDay: { id: string; day_number: number; title: string | null; routine: string } | null
  pendingSurveys: number
  days: RoutineDay[]
  routineName: string
  completedDayIds: string[]
}

export function ClientHome() {
  const { profile } = useAuth()
  const [days, setDays] = useState<RoutineDay[]>([])
  const [routineName, setRoutineName] = useState('')
  const [completedDayIds, setCompletedDayIds] = useState<string[]>([])
  const [nextDayId, setNextDayId] = useState<string | null>(null)
  const [pendingSurveys, setPendingSurveys] = useState(0)
  const [error, setError] = useState<string | null>(null)
  const [ready, setReady] = useState(false)
  const pendingPayments = useOpenPayments(profile?.id)

  function applyHome(cached: HomeCache) {
    setDays(cached.days || [])
    setRoutineName(cached.routineName || cached.nextDay?.routine || '')
    setCompletedDayIds(cached.completedDayIds || [])
    setNextDayId(cached.nextDay?.id || cached.days?.[0]?.id || null)
    setPendingSurveys(cached.pendingSurveys || 0)
    setReady(true)
  }

  useEffect(() => {
    if (!profile) return
    const clientId = profile.id
    const homeKey = `home:${clientId}`
    let cancelled = false

    async function loadHome() {
      const cached = await cacheGet<HomeCache>(homeKey)
      if (cached && !cancelled) applyHome(cached)

      if (!supabase || isOffline()) {
        if (!cached && !cancelled) setError('Sin conexión y todavía no hay una rutina guardada en este celular.')
        if (!cancelled) setReady(true)
        return
      }

      const client = supabase
      try {
        const [routineResult, surveyResult] = await Promise.all([
          client.from('routines').select('*').eq('client_id', clientId).order('created_at', { ascending: false }).limit(1).maybeSingle(),
          client.from('survey_assignments').select('id', { count: 'exact', head: true }).eq('client_id', clientId).is('completed_at', null),
        ])
        if (routineResult.error) {
          throw new Error(routineResult.error.message || 'No se pudo cargar la rutina')
        }
        const routine = routineResult.data as Routine | null
        let nextDays: RoutineDay[] = []
        let completed: string[] = []
        let nextId: string | null = null
        if (routine) {
          const [{ data: dayData }, { data: done }] = await Promise.all([
            client.from('routine_days').select('*').eq('routine_id', routine.id).order('day_number'),
            client.from('workout_logs').select('day_id').eq('client_id', clientId).not('completed_at', 'is', null),
          ])
          nextDays = (dayData || []) as RoutineDay[]
          completed = (done || []).map((row) => row.day_id).filter(Boolean) as string[]
          const doneSet = new Set(completed)
          nextId = nextDays.find((day) => !doneSet.has(day.id))?.id || nextDays[0]?.id || null
        }
        const nextSurveys = surveyResult.error ? 0 : surveyResult.count || 0
        const nextDay = nextDays.find((day) => day.id === nextId)
        const payload: HomeCache = {
          days: nextDays,
          routineName: routine?.name || '',
          completedDayIds: completed,
          pendingSurveys: nextSurveys,
          nextDay: nextDay && routine ? { id: nextDay.id, day_number: nextDay.day_number, title: nextDay.title, routine: routine.name } : null,
        }
        if (cancelled) return
        applyHome(payload)
        setError(null)
        await mergeCache(homeKey, payload, payload)
      } catch (cause) {
        if (cancelled) return
        if (cached) {
          applyHome(cached)
          return
        }
        setError(cause instanceof Error ? cause.message : 'No se pudo cargar la rutina. Probá de nuevo cuando vuelva internet.')
        setReady(true)
      }
    }

    void loadHome()
    return () => {
      cancelled = true
    }
  }, [profile])

  const completed = new Set(completedDayIds)

  return (
    <section className="client-home">
      <p className="page-kicker">Tu entrenamiento</p>
      <h1 className="page-title">Hola, {profile?.display_name}</h1>
      <Phrase />
      <p className="page-lead">Elegí el día y anotá cada serie con el pulgar.</p>
      {(pendingPayments > 0 || pendingSurveys > 0) && (
        <div className="notice-stack">
          {pendingPayments > 0 && <Link className="notice-pill" to="/pagos">Tenés la cuota para pagar</Link>}
          {pendingSurveys > 0 && <Link className="notice-pill" to="/encuestas">{pendingSurveys === 1 ? 'Tenés 1 encuesta pendiente' : `Tenés ${pendingSurveys} encuestas pendientes`}</Link>}
        </div>
      )}
      {error && <p className="error notice">{error}</p>}
      {!ready && <p className="muted">Cargando tu rutina…</p>}
      {ready && routineName && <p className="muted routine-name">{routineName}</p>}
      {ready && days.map((day) => (
        <Link key={day.id} className={day.id === nextDayId ? 'routine-card session-card' : 'routine-card'} to={`/dia/${day.id}`}>
          <span>
            <strong>{dayLabel(day)}</strong>
            <span className="muted">
              {completed.has(day.id) ? 'Ya lo hiciste · podés repetirlo' : day.id === nextDayId ? 'Próximo día sugerido' : 'Tocá para entrenar'}
            </span>
          </span>
          <span className="go">{completed.has(day.id) ? 'Repetir' : 'Hacer'}</span>
        </Link>
      ))}
      {ready && days.length === 0 && !error && <p className="empty">Todavía no tenés una rutina asignada.</p>}
      <div className="link-row">
        <Link className="btn secondary" to="/progreso">Ver progreso</Link>
        <Link className="btn secondary" to="/historial">Ver historial</Link>
      </div>
      {profile && <ClientFiles clientId={profile.id} canUpload={false} />}
    </section>
  )
}
