import { useEffect, useState } from 'react'

function announceDone() {
  if (typeof navigator !== 'undefined' && navigator.vibrate) navigator.vibrate([180, 80, 180])
  try {
    const context = new AudioContext()
    const oscillator = context.createOscillator()
    const gain = context.createGain()
    oscillator.frequency.value = 880
    gain.gain.value = 0.05
    oscillator.connect(gain)
    gain.connect(context.destination)
    oscillator.start()
    oscillator.stop(context.currentTime + 0.25)
    oscillator.onended = () => void context.close()
  } catch {
    // El aviso visual alcanza si el navegador no deja sonar.
  }
}

export function RestTimer({ endsAt, onDone }: { endsAt: number; onDone: () => void }) {
  const [now, setNow] = useState(Date.now())
  const [announced, setAnnounced] = useState(false)
  const left = Math.max(0, Math.ceil((endsAt - now) / 1000))
  const finished = left <= 0

  useEffect(() => {
    setAnnounced(false)
    setNow(Date.now())
  }, [endsAt])

  useEffect(() => {
    const timer = window.setInterval(() => setNow(Date.now()), 250)
    const onVisible = () => setNow(Date.now())
    document.addEventListener('visibilitychange', onVisible)
    return () => {
      window.clearInterval(timer)
      document.removeEventListener('visibilitychange', onVisible)
    }
  }, [])

  useEffect(() => {
    if (!finished || announced) return
    setAnnounced(true)
    announceDone()
  }, [finished, announced])

  const minutes = Math.floor(left / 60)
  const rest = String(left % 60).padStart(2, '0')

  return (
    <div className="rest-timer" role="timer" aria-live="polite">
      <span>{finished ? 'Descanso terminado' : 'Descanso'}</span>
      <strong>{finished ? 'Listo' : `${minutes}:${rest}`}</strong>
      <button className="btn secondary" type="button" onClick={onDone}>{finished ? 'Cerrar' : 'Saltar'}</button>
    </div>
  )
}
