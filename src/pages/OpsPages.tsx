import { useEffect, useState, type FormEvent } from 'react'
import { Bars } from '../components/Bars'
import { useAuth } from '../lib/auth'
import { supabase } from '../lib/supabase'
import type { Profile } from '../lib/types'
import { loadWorkouts, type LoggedSet, type WorkoutSummary } from '../lib/workouts'
import { FEE_AMOUNT, addMonth, feeIsDue, feeIsOverdue, formatFeeDate, markFeePaid, money, periodLabel, todayMendoza } from '../lib/fees'

type Payment = {
  id: string
  client_id: string
  amount: number
  period_label: string
  due_on: string | null
  paid_on: string | null
  notes: string | null
}

type Evaluation = {
  id: string
  client_id: string
  title: string
  kind: 'evaluacion' | 'reevaluacion'
  storage_path: string
  created_at: string
}

type Survey = {
  id: string
  title: string
  after_workout: boolean
}

type Question = {
  id: string
  survey_id: string | null
  prompt: string
  kind: 'text' | 'scale'
  sort_order: number
  active: boolean
}

type Assignment = {
  id: string
  survey_id: string
  client_id: string
  completed_at: string | null
  surveys?: { title: string } | null
  profiles?: { display_name: string } | null
}

type AssignmentQuestion = {
  id: string
  assignment_id: string
  question_id: string | null
  prompt: string
  kind: 'text' | 'scale'
  sort_order: number
}

type Answer = {
  id: string
  client_id: string
  question_id: string | null
  assignment_id: string | null
  prompt_text: string | null
  answer: string
  created_at: string
  profiles?: { display_name: string } | null
  survey_questions?: { prompt: string } | null
}

async function loadSets(workoutIds: string[]) {
  if (!supabase || workoutIds.length === 0) return [] as LoggedSet[]
  const { data, error } = await supabase
    .from('set_logs')
    .select('*, routine_exercises(name), day_exercises(exercise_library(name))')
    .in('workout_log_id', workoutIds)
  if (error) throw new Error(error.message)
  return (data || []) as LoggedSet[]
}

function volumeOf(sets: LoggedSet[]) {
  return sets.reduce((sum, set) => sum + (set.weight_kg || 0) * (set.reps || 0), 0)
}

function bestLoads(sets: LoggedSet[]) {
  const best = new Map<string, number>()
  for (const set of sets) {
    const name = set.routine_exercises?.name || set.day_exercises?.exercise_library?.name || 'Ejercicio'
    const weight = set.weight_kg || 0
    best.set(name, Math.max(best.get(name) || 0, weight))
  }
  return [...best.entries()].map(([label, value]) => ({ label, value })).sort((a, b) => b.value - a.value).slice(0, 8)
}

function weekCounts(workouts: WorkoutSummary[]) {
  const counts = new Map<string, number>()
  for (const workout of workouts) {
    const date = new Date(workout.performed_at)
    const label = date.toLocaleDateString('es-AR', { day: 'numeric', month: 'short', timeZone: 'America/Argentina/Mendoza' })
    counts.set(label, (counts.get(label) || 0) + 1)
  }
  return [...counts.entries()].slice(0, 8).reverse().map(([label, value]) => ({ label, value }))
}

export function ClientProgress({ clientId }: { clientId: string }) {
  const [workouts, setWorkouts] = useState<WorkoutSummary[]>([])
  const [sets, setSets] = useState<LoggedSet[]>([])
  const [error, setError] = useState<string | null>(null)
  const [loaded, setLoaded] = useState(false)

  useEffect(() => {
    setLoaded(false)
    loadWorkouts(clientId).then(async (result) => {
      if (result.error) {
        setError(result.error)
        setLoaded(true)
        return
      }
      const done = result.data.filter((workout) => workout.completed_at)
      setWorkouts(done)
      try {
        setSets(await loadSets(done.map((workout) => workout.id)))
      } catch (err) {
        setError(err instanceof Error ? err.message : 'No se pudo cargar el progreso')
      }
      setLoaded(true)
    })
  }, [clientId])

  return (
    <section className="card">
      <h2>Progreso</h2>
      {!loaded && <p className="muted">Cargando progreso…</p>}
      {error && <p className="error notice">{error}</p>}
      {loaded && <p className="muted">{workouts.length} {workouts.length === 1 ? 'sesión' : 'sesiones'} · volumen {Math.round(volumeOf(sets))} kg</p>}
      {loaded && (sets.length === 0 ? <p className="empty">Todavía no hay cargas para graficar.</p> : <Bars items={bestLoads(sets)} />)}
    </section>
  )
}

export function ProgressPage() {
  const { profile } = useAuth()
  const [workouts, setWorkouts] = useState<WorkoutSummary[]>([])
  const [sets, setSets] = useState<LoggedSet[]>([])
  const [error, setError] = useState<string | null>(null)
  const [loaded, setLoaded] = useState(false)

  useEffect(() => {
    if (!profile) return
    setLoaded(false)
    loadWorkouts(profile.id).then(async (result) => {
      if (result.error) {
        setError(result.error)
        setLoaded(true)
        return
      }
      const done = result.data.filter((workout) => workout.completed_at)
      setWorkouts(done)
      try {
        setSets(await loadSets(done.map((workout) => workout.id)))
      } catch (err) {
        setError(err instanceof Error ? err.message : 'No se pudo cargar el progreso')
      }
      setLoaded(true)
    })
  }, [profile])

  return (
    <section>
      <p className="page-kicker">Tu progreso</p>
      <h1 className="page-title">Cargas</h1>
      <p className="page-lead">Días entrenados y el peso más alto de cada ejercicio.</p>
      {!loaded && <p className="muted">Cargando progreso…</p>}
      {error && <p className="error notice">{error}</p>}
      {loaded && (
        <>
          <section className="card" style={{ marginTop: 16 }}>
            <h2>{workouts.length} {workouts.length === 1 ? 'sesión' : 'sesiones'}</h2>
            <p className="muted">Volumen total {Math.round(volumeOf(sets))} kg</p>
            {workouts.length === 0 ? <p className="empty">Todavía no hay sesiones para graficar.</p> : <Bars items={weekCounts(workouts)} />}
          </section>
          <section className="card">
            <h2>Mejor carga</h2>
            {sets.length === 0 ? <p className="empty">Cuando guardes series, acá aparece el peso.</p> : <Bars items={bestLoads(sets)} />}
          </section>
        </>
      )}
    </section>
  )
}

export function ReportsPage() {
  const [clients, setClients] = useState<Profile[]>([])
  const [clientId, setClientId] = useState('')
  const [from, setFrom] = useState('')
  const [to, setTo] = useState('')
  const [workouts, setWorkouts] = useState<WorkoutSummary[]>([])
  const [sets, setSets] = useState<LoggedSet[]>([])
  const [error, setError] = useState<string | null>(null)
  const [busy, setBusy] = useState(false)

  useEffect(() => {
    if (!supabase) return
    supabase.from('profiles').select('*').eq('role', 'client').order('display_name').then(({ data }) => {
      setClients((data || []) as Profile[])
    })
  }, [])

  async function run(event: FormEvent) {
    event.preventDefault()
    setBusy(true)
    setError(null)
    const result = await loadWorkouts(clientId || undefined)
    if (result.error) {
      setBusy(false)
      setError(result.error)
      return
    }
    const start = from ? new Date(`${from}T00:00:00-03:00`).getTime() : 0
    const end = to ? new Date(`${to}T23:59:59-03:00`).getTime() : Date.now()
    const filtered = result.data.filter((workout) => {
      const time = new Date(workout.performed_at).getTime()
      return workout.completed_at && time >= start && time <= end
    })
    setWorkouts(filtered)
    try {
      setSets(await loadSets(filtered.map((workout) => workout.id)))
    } catch (err) {
      setError(err instanceof Error ? err.message : 'No se pudo armar el reporte')
    }
    setBusy(false)
  }

  const days = new Set(workouts.map((workout) => new Date(workout.performed_at).toLocaleDateString('en-CA', { timeZone: 'America/Argentina/Mendoza' }))).size

  return (
    <section>
      <p className="page-kicker">Para el alumno</p>
      <h1 className="page-title">Reportes</h1>
      <p className="page-lead">Elegí un período y mirá las cargas. Después lo ajustamos con lo que Bona quiera ver.</p>
      <form className="card" style={{ marginTop: 16 }} onSubmit={run}>
        <label htmlFor="reportClient">Cliente</label>
        <select id="reportClient" value={clientId} onChange={(e) => setClientId(e.target.value)}>
          <option value="">Todos</option>
          {clients.map((client) => (
            <option key={client.id} value={client.id}>{client.display_name}</option>
          ))}
        </select>
        <div className="row">
          <div>
            <label htmlFor="reportFrom">Desde</label>
            <input id="reportFrom" type="date" value={from} onChange={(e) => setFrom(e.target.value)} />
          </div>
          <div>
            <label htmlFor="reportTo">Hasta</label>
            <input id="reportTo" type="date" value={to} onChange={(e) => setTo(e.target.value)} />
          </div>
        </div>
        <button className="btn" disabled={busy} type="submit">Armar reporte</button>
      </form>
      {error && <p className="error notice">{error}</p>}
      {workouts.length > 0 && (
        <>
          <section className="card">
            <h2>{days} {days === 1 ? 'día' : 'días'} · {workouts.length} sesiones</h2>
            <p className="muted">Volumen {Math.round(volumeOf(sets))} kg · {sets.length} series</p>
            <Bars items={weekCounts(workouts)} />
          </section>
          <section className="card">
            <h2>Mejor carga</h2>
            <Bars items={bestLoads(sets)} />
          </section>
        </>
      )}
    </section>
  )
}

export function SurveysPage() {
  const { profile } = useAuth()
  const trainer = profile?.role === 'trainer'
  const [clients, setClients] = useState<Profile[]>([])
  const [surveys, setSurveys] = useState<Survey[]>([])
  const [questions, setQuestions] = useState<Question[]>([])
  const [assignments, setAssignments] = useState<Assignment[]>([])
  const [openAssignment, setOpenAssignment] = useState<Assignment | null>(null)
  const [openQuestions, setOpenQuestions] = useState<AssignmentQuestion[]>([])
  const [answers, setAnswers] = useState<Answer[]>([])
  const [title, setTitle] = useState('')
  const [selectedSurvey, setSelectedSurvey] = useState('')
  const [prompt, setPrompt] = useState('')
  const [kind, setKind] = useState<'text' | 'scale'>('scale')
  const [assignClient, setAssignClient] = useState('')
  const [drafts, setDrafts] = useState<Record<string, string>>({})
  const [message, setMessage] = useState<string | null>(null)
  const [error, setError] = useState<string | null>(null)
  const [loaded, setLoaded] = useState(false)

  async function refresh() {
    if (!supabase) return
    const surveyQuery = supabase.from('surveys').select('*').order('created_at', { ascending: false })
    const assignmentQuery = trainer
      ? supabase.from('survey_assignments').select('*, surveys(title), profiles(display_name)').order('assigned_at', { ascending: false })
      : supabase.from('survey_assignments').select('*, surveys(title)').eq('client_id', profile?.id || '').order('assigned_at', { ascending: false })
    const [{ data: surveyData, error: surveyError }, { data: questionData, error: questionError }, { data: assignmentData, error: assignmentError }, { data: answerData, error: answerError }] = await Promise.all([
      surveyQuery,
      supabase.from('survey_questions').select('*').eq('active', true).order('sort_order'),
      assignmentQuery,
      supabase.from('survey_answers').select('*, profiles(display_name), survey_questions(prompt)').order('created_at', { ascending: false }).limit(40),
    ])
    if (surveyError || questionError || assignmentError || answerError) {
      setError(surveyError?.message || questionError?.message || assignmentError?.message || answerError?.message || 'No se pudieron cargar las encuestas')
    }
    setSurveys((surveyData || []) as Survey[])
    setQuestions((questionData || []) as Question[])
    setAssignments((assignmentData || []) as Assignment[])
    setAnswers((answerData || []) as Answer[])
    if (trainer && supabase) {
      const { data } = await supabase.from('profiles').select('*').eq('role', 'client').order('display_name')
      setClients((data || []) as Profile[])
    }
    setLoaded(true)
  }

  useEffect(() => {
    refresh()
  }, [profile, trainer])

  async function createSurvey(event: FormEvent) {
    event.preventDefault()
    if (!supabase) return
    const { data, error: insertError } = await supabase.from('surveys').insert({ title: title.trim(), after_workout: false }).select('*').single()
    if (insertError || !data) setError(insertError?.message || 'No se pudo crear la encuesta')
    else {
      setTitle('')
      setSelectedSurvey(data.id)
      setMessage('Encuesta creada. Ahora sumá las preguntas.')
      await refresh()
    }
  }

  async function addQuestion(event: FormEvent) {
    event.preventDefault()
    if (!supabase || !selectedSurvey) return
    const current = questions.filter((question) => question.survey_id === selectedSurvey)
    const { error: insertError } = await supabase.from('survey_questions').insert({
      survey_id: selectedSurvey,
      prompt: prompt.trim(),
      kind,
      sort_order: current.length,
    })
    if (insertError) setError(insertError.message)
    else {
      setPrompt('')
      setMessage('Pregunta guardada')
      await refresh()
    }
  }

  async function assignSurvey(event: FormEvent) {
    event.preventDefault()
    if (!supabase || !selectedSurvey) return
    const { error: insertError } = await supabase.from('survey_assignments').insert({
      survey_id: selectedSurvey,
      client_id: assignClient,
    })
    if (insertError) setError(insertError.message.includes('duplicate') ? 'Esa encuesta ya está asignada a ese alumno' : insertError.message)
    else {
      setMessage('Encuesta asignada')
      await refresh()
    }
  }

  async function openSurvey(assignment: Assignment) {
    if (!supabase) return
    setError(null)
    setMessage(null)
    setDrafts({})
    const { data, error: loadError } = await supabase
      .from('survey_assignment_questions')
      .select('*')
      .eq('assignment_id', assignment.id)
      .order('sort_order')
    if (loadError) {
      setError(loadError.message)
      return
    }
    setOpenAssignment(assignment)
    setOpenQuestions((data || []) as AssignmentQuestion[])
  }

  async function sendAnswers(event: FormEvent) {
    event.preventDefault()
    if (!supabase || !profile || !openAssignment) return
    const rows = openQuestions
      .map((question) => ({
        client_id: profile.id,
        question_id: question.question_id,
        assignment_id: openAssignment.id,
        assignment_question_id: question.id,
        prompt_text: question.prompt,
        answer: (drafts[question.id] || '').trim(),
      }))
      .filter((row) => row.answer)
    if (rows.length !== openQuestions.length) {
      setError('Respondé todas las preguntas')
      return
    }
    const { data: existing } = await supabase
      .from('survey_answers')
      .select('assignment_question_id')
      .eq('assignment_id', openAssignment.id)
    const saved = new Set((existing || []).map((row) => row.assignment_question_id))
    const missing = rows.filter((row) => !saved.has(row.assignment_question_id))
    if (missing.length > 0) {
      const { error: insertError } = await supabase.from('survey_answers').insert(missing)
      if (insertError && !/duplicate/i.test(insertError.message)) {
        setError(insertError.message)
        return
      }
    }
    const { error: closeError } = await supabase
      .from('survey_assignments')
      .update({ completed_at: new Date().toISOString() })
      .eq('id', openAssignment.id)
      .is('completed_at', null)
    if (closeError) setError(closeError.message)
    else {
      setOpenAssignment(null)
      setOpenQuestions([])
      setDrafts({})
      setMessage('Respuestas enviadas')
      await refresh()
    }
  }

  const surveyQuestions = questions.filter((question) => question.survey_id === selectedSurvey)
  const pending = assignments.filter((assignment) => !assignment.completed_at)

  return (
    <section>
      <p className="page-kicker">Seguimiento</p>
      <h1 className="page-title">Encuestas</h1>
      <p className="page-lead">{trainer ? 'Creá una encuesta, sumá preguntas y asignala a cada alumno.' : 'Respondé las encuestas que te asignó el Profe.'}</p>
      {trainer && (
        <>
          <form className="card" style={{ marginTop: 16 }} onSubmit={createSurvey}>
            <label htmlFor="surveyTitle">Nueva encuesta</label>
            <input id="surveyTitle" value={title} onChange={(e) => setTitle(e.target.value)} required />
            <button className="btn" type="submit">Crear encuesta</button>
          </form>
          <section className="card">
            <label htmlFor="surveyPick">Encuesta</label>
            <select id="surveyPick" value={selectedSurvey} onChange={(e) => setSelectedSurvey(e.target.value)}>
              <option value="">Elegí una encuesta</option>
              {surveys.map((survey) => (
                <option key={survey.id} value={survey.id}>{survey.title}</option>
              ))}
            </select>
            {selectedSurvey && (
              <>
                <label className="check-row">
                  <input
                    type="checkbox"
                    checked={Boolean(surveys.find((survey) => survey.id === selectedSurvey)?.after_workout)}
                    onChange={(e) => {
                      if (!supabase) return
                      const checked = e.target.checked
                      void supabase.from('surveys').update({ after_workout: checked }).eq('id', selectedSurvey).then(({ error: updateError }) => {
                        if (updateError) setError(updateError.message)
                        else {
                          setMessage(checked ? 'Esta encuesta se pide al terminar cada entrenamiento.' : 'Esta encuesta ya no se pide al terminar el entrenamiento.')
                          void refresh()
                        }
                      })
                    }}
                  />
                  Pedir después de cada entrenamiento
                </label>
                <form onSubmit={addQuestion}>
                  <label htmlFor="surveyPrompt">Pregunta</label>
                  <input id="surveyPrompt" value={prompt} onChange={(e) => setPrompt(e.target.value)} required />
                  <label htmlFor="surveyKind">Tipo</label>
                  <select id="surveyKind" value={kind} onChange={(e) => setKind(e.target.value as 'text' | 'scale')}>
                    <option value="scale">Escala del 1 al 7</option>
                    <option value="text">Texto</option>
                  </select>
                  <button className="btn" type="submit">Guardar pregunta</button>
                </form>
                {surveyQuestions.map((question) => (
                  <div className="person-card" key={question.id}>
                    <span>
                      <strong>{question.prompt}</strong>
                      <span className="muted">{question.kind === 'scale' ? 'Escala del 1 al 7' : 'Texto'}</span>
                    </span>
                  </div>
                ))}
                <form onSubmit={assignSurvey}>
                  <label htmlFor="surveyClient">Asignar a</label>
                  <select id="surveyClient" value={assignClient} onChange={(e) => setAssignClient(e.target.value)} required>
                    <option value="">Elegí un alumno</option>
                    {clients.map((client) => (
                      <option key={client.id} value={client.id}>{client.display_name}</option>
                    ))}
                  </select>
                  <button className="btn secondary" disabled={surveyQuestions.length === 0} type="submit">Asignar encuesta</button>
                </form>
              </>
            )}
          </section>
          <section>
            <h2>Asignadas</h2>
            {!loaded && <p className="muted">Cargando encuestas…</p>}
            {loaded && assignments.length === 0 && <p className="empty">Todavía no hay encuestas asignadas.</p>}
            {assignments.map((assignment) => (
              <div className="person-card" key={assignment.id}>
                <span>
                  <strong>{assignment.profiles?.display_name || 'Alumno'}</strong>
                  <span className="muted">{assignment.surveys?.title || 'Encuesta'} · {assignment.completed_at ? 'Respondida' : 'Pendiente'}</span>
                </span>
              </div>
            ))}
          </section>
        </>
      )}
      {!trainer && !openAssignment && (
        <section style={{ marginTop: 16 }}>
          {!loaded && <p className="muted">Cargando encuestas…</p>}
          {loaded && pending.length === 0 && <p className="empty">No tenés encuestas pendientes.</p>}
          {pending.map((assignment) => (
            <button className="person-card" type="button" key={assignment.id} onClick={() => void openSurvey(assignment)}>
              <span>
                <strong>{assignment.surveys?.title || 'Encuesta'}</strong>
                <span className="muted">Pendiente</span>
              </span>
              <span className="go">Responder</span>
            </button>
          ))}
        </section>
      )}
      {!trainer && openAssignment && (
        <form onSubmit={sendAnswers}>
          <h2 style={{ marginTop: 16 }}>{openAssignment.surveys?.title || 'Encuesta'}</h2>
          {openQuestions.map((question) => (
            <section className="card" key={question.id}>
              <h2>{question.prompt}</h2>
              {question.kind === 'scale' ? (
                <div className="score-row">
                  {[1, 2, 3, 4, 5, 6, 7].map((value) => (
                    <button
                      key={value}
                      className={drafts[question.id] === String(value) ? 'score on' : 'score'}
                      type="button"
                      onClick={() => setDrafts((current) => ({ ...current, [question.id]: String(value) }))}
                    >
                      {value}
                    </button>
                  ))}
                </div>
              ) : (
                <textarea value={drafts[question.id] || ''} onChange={(e) => setDrafts((current) => ({ ...current, [question.id]: e.target.value }))} />
              )}
            </section>
          ))}
          <button className="btn" type="submit">Enviar respuestas</button>
        </form>
      )}
      {message && <p className="ok notice">{message}</p>}
      {error && <p className="error notice">{error}</p>}
      {trainer && answers.length > 0 && (
        <section style={{ marginTop: 18 }}>
          <h2>Últimas respuestas</h2>
          {answers.map((answer) => (
            <div className="person-card" key={answer.id}>
              <span>
                <strong>{answer.profiles?.display_name || 'Cliente'}</strong>
                <span className="muted">{answer.prompt_text || answer.survey_questions?.prompt || 'Pregunta'}: {answer.answer}</span>
              </span>
            </div>
          ))}
        </section>
      )}
    </section>
  )
}

export function PaymentsPage() {
  const { profile } = useAuth()
  const trainer = profile?.role === 'trainer'
  const [clients, setClients] = useState<Profile[]>([])
  const [items, setItems] = useState<Payment[]>([])
  const [error, setError] = useState<string | null>(null)
  const [message, setMessage] = useState<string | null>(null)
  const [busy, setBusy] = useState(false)
  const [loaded, setLoaded] = useState(false)
  const today = todayMendoza()

  async function refresh() {
    if (!supabase) return
    const query = supabase.from('payments').select('*').not('paid_on', 'is', null).order('paid_on', { ascending: false })
    const paid = trainer ? await query : await query.eq('client_id', profile?.id || '')
    if (paid.error) setError(paid.error.message)
    else setItems((paid.data || []) as Payment[])
    if (trainer) {
      const people = await supabase.from('profiles').select('*').eq('role', 'client').order('display_name')
      if (people.error) setError(people.error.message)
      else setClients((people.data || []) as Profile[])
    }
    setLoaded(true)
  }

  useEffect(() => {
    refresh()
  }, [profile, trainer])

  async function collect(client: Profile) {
    setBusy(true)
    setError(null)
    setMessage(null)
    const problem = await markFeePaid(client)
    if (problem) {
      setBusy(false)
      setError(problem)
      return
    }
    const nextDue = client.fee_due_on ? addMonth(client.fee_due_on) : null
    setClients((current) => current.map((row) => row.id === client.id ? { ...row, fee_due_on: nextDue } : row))
    setItems((current) => [{
      id: `paid-${client.id}-${client.fee_due_on}`,
      client_id: client.id,
      amount: FEE_AMOUNT,
      period_label: client.fee_due_on ? periodLabel(client.fee_due_on) : 'Cuota',
      due_on: client.fee_due_on,
      paid_on: today,
      notes: null,
    }, ...current])
    setMessage(`Pago de ${client.display_name} marcado. El próximo cobro quedó para el mes siguiente.`)
    setBusy(false)
    await refresh()
  }

  const dueClients = clients.filter((client) => feeIsDue(client.fee_due_on, today))
  const clientDue = !trainer && feeIsDue(profile?.fee_due_on, today)

  return (
    <section>
      <p className="page-kicker">Cuotas</p>
      <h1 className="page-title">Cuotas</h1>
      <p className="page-lead">Cada cuota es de {money(FEE_AMOUNT)}. Se muestra el día del cobro.</p>
      {error && <p className="error notice">{error}</p>}
      {message && <p className="ok notice">{message}</p>}
      {trainer && (
        <>
          <h2>Por cobrar</h2>
          {!loaded && <p className="muted">Cargando cuotas…</p>}
          {loaded && dueClients.length === 0 && <p className="empty">Hoy no hay cuotas por cobrar.</p>}
          {dueClients.map((client) => (
            <div className="person-card" key={client.id}>
              <span>
                <strong>{client.display_name}</strong>
                <span className="muted">
                  {money(FEE_AMOUNT)} · {client.fee_due_on ? formatFeeDate(client.fee_due_on) : ''}
                  {feeIsOverdue(client.fee_due_on, today) ? ' · vencida' : ' · hoy'}
                </span>
              </span>
              <button className="btn secondary" disabled={busy} type="button" onClick={() => void collect(client)}>Marcar pago</button>
            </div>
          ))}
        </>
      )}
      {!trainer && (
        <div className="card" style={{ marginTop: 16 }}>
          {clientDue && profile?.fee_due_on ? (
            <>
              <h2>{feeIsOverdue(profile.fee_due_on, today) ? 'Cuota vencida' : 'Cuota de hoy'}</h2>
              <p>{money(FEE_AMOUNT)} · {formatFeeDate(profile.fee_due_on)}</p>
            </>
          ) : (
            <>
              <h2>Cuota al día</h2>
              <p className="muted">{profile?.fee_due_on ? `Próximo cobro: ${formatFeeDate(profile.fee_due_on)}` : 'Todavía no hay una fecha de cuota.'}</p>
            </>
          )}
        </div>
      )}
      <h2>Pagos</h2>
      {!loaded && <p className="muted">Cargando pagos…</p>}
      {loaded && items.length === 0 && <p className="empty">Todavía no hay pagos registrados.</p>}
      {items.map((item) => (
        <div className="person-card" key={item.id}>
          <span>
            <strong>{trainer ? (clients.find((client) => client.id === item.client_id)?.display_name || 'Cliente') : item.period_label}</strong>
            <span className="muted">{trainer ? `${item.period_label} · ` : ''}{money(Number(item.amount))}{item.paid_on ? ` · pagó el ${formatFeeDate(item.paid_on)}` : ''}</span>
          </span>
        </div>
      ))}
    </section>
  )
}

export function ClientFiles({ clientId, canUpload }: { clientId: string; canUpload: boolean }) {
  const [items, setItems] = useState<Evaluation[]>([])
  const [title, setTitle] = useState('')
  const [kind, setKind] = useState<'evaluacion' | 'reevaluacion'>('evaluacion')
  const [file, setFile] = useState<File | null>(null)
  const [error, setError] = useState<string | null>(null)
  const [loaded, setLoaded] = useState(false)

  async function refresh() {
    if (!supabase) return
    const { data, error: loadError } = await supabase.from('evaluation_files').select('*').eq('client_id', clientId).order('created_at', { ascending: false })
    if (loadError) setError(loadError.message)
    else setItems((data || []) as Evaluation[])
    setLoaded(true)
  }

  useEffect(() => {
    refresh()
  }, [clientId])

  async function upload(event: FormEvent) {
    event.preventDefault()
    if (!supabase || !file) return
    if (file.type !== 'application/pdf') {
      setError('El archivo tiene que ser un PDF')
      return
    }
    const path = `${clientId}/${crypto.randomUUID()}.pdf`
    const { error: uploadError } = await supabase.storage.from('evaluations').upload(path, file, { contentType: 'application/pdf' })
    if (uploadError) {
      setError(uploadError.message)
      return
    }
    const { error: insertError } = await supabase.from('evaluation_files').insert({
      client_id: clientId,
      title: title.trim(),
      kind,
      storage_path: path,
    })
    if (insertError) setError(insertError.message)
    else {
      setTitle('')
      setFile(null)
      await refresh()
    }
  }

  async function openFile(path: string) {
    if (!supabase) return
    const { data, error: signError } = await supabase.storage.from('evaluations').createSignedUrl(path, 60)
    if (signError || !data) setError(signError?.message || 'No se pudo abrir el PDF')
    else window.open(data.signedUrl, '_blank', 'noopener')
  }

  return (
    <section className="card">
      <h2>Evaluaciones</h2>
      {canUpload && (
        <form onSubmit={upload}>
          <label htmlFor="evalTitle">Título</label>
          <input id="evalTitle" value={title} onChange={(e) => setTitle(e.target.value)} required />
          <label htmlFor="evalKind">Tipo</label>
          <select id="evalKind" value={kind} onChange={(e) => setKind(e.target.value as 'evaluacion' | 'reevaluacion')}>
            <option value="evaluacion">Evaluación</option>
            <option value="reevaluacion">Reevaluación</option>
          </select>
          <label htmlFor="evalFile">PDF</label>
          <input id="evalFile" type="file" accept="application/pdf" onChange={(e) => setFile(e.target.files?.[0] || null)} required />
          <button className="btn" type="submit">Subir PDF</button>
        </form>
      )}
      {error && <p className="error notice">{error}</p>}
      {!loaded && <p className="muted">Cargando evaluaciones…</p>}
      {loaded && items.length === 0 && <p className="empty">Todavía no hay evaluaciones.</p>}
      {items.map((item) => (
        <button className="person-card" type="button" key={item.id} onClick={() => openFile(item.storage_path)}>
          <span>
            <strong>{item.title}</strong>
            <span className="muted">{item.kind === 'reevaluacion' ? 'Reevaluación' : 'Evaluación'}</span>
          </span>
          <span className="go">Abrir</span>
        </button>
      ))}
    </section>
  )
}

export function ClientAccount({ client, onSaved }: { client: Profile; onSaved: (client: Profile) => void }) {
  const [name, setName] = useState(client.display_name)
  const [feeDate, setFeeDate] = useState(client.fee_due_on || '')
  const [error, setError] = useState<string | null>(null)

  useEffect(() => {
    setName(client.display_name)
    setFeeDate(client.fee_due_on || '')
  }, [client.display_name, client.fee_due_on])

  async function saveFee(event: FormEvent) {
    event.preventDefault()
    if (!supabase) return
    const { data, error: updateError } = await supabase
      .from('profiles')
      .update({ fee_due_on: feeDate || null })
      .eq('id', client.id)
      .select('*')
      .single()
    if (updateError || !data) setError(updateError?.message || 'No se pudo guardar la fecha')
    else onSaved(data as Profile)
  }

  async function save(event: FormEvent) {
    event.preventDefault()
    if (!supabase) return
    const { data, error: updateError } = await supabase
      .from('profiles')
      .update({ display_name: name.trim() })
      .eq('id', client.id)
      .select('*')
      .single()
    if (updateError || !data) setError(updateError?.message || 'No se pudo guardar')
    else onSaved(data as Profile)
  }

  async function toggle() {
    if (!supabase) return
    const { data, error: updateError } = await supabase
      .from('profiles')
      .update({ active: !client.active })
      .eq('id', client.id)
      .select('*')
      .single()
    if (updateError || !data) setError(updateError?.message || 'No se pudo cambiar el acceso')
    else onSaved(data as Profile)
  }

  return (
    <section className="card">
      <h2>Cuenta</h2>
      <form onSubmit={save}>
        <label htmlFor="clientName">Nombre</label>
        <input id="clientName" value={name} onChange={(e) => setName(e.target.value)} required />
        <button className="btn" type="submit">Guardar nombre</button>
      </form>
      <form onSubmit={saveFee}>
        <label htmlFor="clientFee">Fecha de cuota</label>
        <input id="clientFee" type="date" value={feeDate} onChange={(e) => setFeeDate(e.target.value)} />
        <button className="btn secondary" type="submit">Guardar fecha</button>
      </form>
      <button className="btn secondary" type="button" onClick={toggle}>
        {client.active === false ? 'Reactivar acceso' : 'Pausar acceso'}
      </button>
      {client.active === false && <p className="muted">Este alumno no puede usar la app hasta que lo reactives.</p>}
      {error && <p className="error notice">{error}</p>}
    </section>
  )
}

export function useOpenPayments(clientId?: string) {
  const { profile } = useAuth()
  if (!clientId || profile?.id !== clientId) return 0
  return feeIsDue(profile.fee_due_on) ? 1 : 0
}

