import { useEffect, useState } from 'react'

export function RestTimer({ seconds, onDone }: { seconds: number; onDone: () => void }) {
  const [left, setLeft] = useState(seconds)

  useEffect(() => {
    setLeft(seconds)
  }, [seconds])

  useEffect(() => {
    if (left <= 0) {
      onDone()
      return
    }
    const timer = window.setTimeout(() => setLeft((value) => value - 1), 1000)
    return () => window.clearTimeout(timer)
  }, [left, onDone])

  const minutes = Math.floor(left / 60)
  const rest = String(left % 60).padStart(2, '0')

  return (
    <div className="rest-timer" role="timer" aria-live="polite">
      <span>Descanso</span>
      <strong>{minutes}:{rest}</strong>
      <button className="btn secondary" type="button" onClick={onDone}>Saltar</button>
    </div>
  )
}
