import { useState, type FormEvent } from 'react'
import { brandLogo, ThemeToggle } from '../components/ThemeToggle'
import { useAuth } from '../lib/auth'
import type { Theme } from '../lib/theme'

export function LoginPage({ theme, onToggleTheme }: { theme: Theme; onToggleTheme: () => void }) {
  const { signIn, configured } = useAuth()
  const [username, setUsername] = useState('')
  const [password, setPassword] = useState('')
  const [error, setError] = useState<string | null>(null)
  const [busy, setBusy] = useState(false)

  async function onSubmit(event: FormEvent) {
    event.preventDefault()
    setBusy(true)
    setError(null)
    try {
      await signIn(username, password)
    } catch (err) {
      setError(err instanceof Error ? err.message : 'No se pudo entrar')
    } finally {
      setBusy(false)
    }
  }

  return (
    <div className="login-page">
      <form className="login-card" onSubmit={onSubmit}>
        <div className="login-theme">
          <ThemeToggle theme={theme} onToggle={onToggleTheme} />
        </div>
        <img src={brandLogo(theme)} alt="Método Bona" />
        <p className="page-kicker" style={{ textAlign: 'center' }}>Entrenamiento</p>
        <h1>Método Bona</h1>
        <p className="page-lead">Entrá con el usuario que te dio el Profe. La sesión queda abierta en este celular.</p>
        {!configured && (
          <p className="error">
            Falta configurar Supabase. Copiá <code>.env.example</code> a <code>.env.local</code> y completá la URL y la clave pública.
          </p>
        )}
        <label htmlFor="username">Usuario</label>
        <input
          id="username"
          autoComplete="username"
          autoCapitalize="none"
          value={username}
          onChange={(e) => setUsername(e.target.value)}
          required
        />
        <label htmlFor="password">Contraseña</label>
        <input
          id="password"
          type="password"
          autoComplete="current-password"
          value={password}
          onChange={(e) => setPassword(e.target.value)}
          required
        />
        {error && <p className="error notice">{error}</p>}
        <button className="btn" disabled={busy || !configured} type="submit">
          {busy ? 'Entrando…' : 'Entrar'}
        </button>
      </form>
    </div>
  )
}
