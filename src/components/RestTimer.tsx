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

export function RestTimer({ seconds, onDone }: { seconds: number; onDone: () => void }) {
  const [left, setLeft] = useState(seconds)
  const [finished, setFinished] = useState(false)

  useEffect(() => {
    setLeft(seconds)
    setFinished(false)
  }, [seconds])

  useEffect(() => {
    if (finished) return
    if (left <= 0) {
      setFinished(true)
      announceDone()
      return
    }
    const timer = window.setTimeout(() => setLeft((value) => value - 1), 1000)
    return () => window.clearTimeout(timer)
  }, [left, finished])

  const minutes = Math.floor(Math.max(left, 0) / 60)
  const rest = String(Math.max(left, 0) % 60).padStart(2, '0')

  return (
    <div className="rest-timer" role="timer" aria-live="polite">
      <span>{finished ? 'Descanso terminado' : 'Descanso'}</span>
      <strong>{finished ? 'Listo' : `${minutes}:${rest}`}</strong>
      <button className="btn secondary" type="button" onClick={onDone}>{finished ? 'Cerrar' : 'Saltar'}</button>
    </div>
  )
}
