import { Navigate, NavLink, Route, Routes, useNavigate } from 'react-router-dom'
import { OfflineBanner } from './components/OfflineBanner'
import { brandLogo, ThemeToggle, useTheme } from './components/ThemeToggle'
import { AuthProvider, useAuth } from './lib/auth'
import { ClientHome, WorkoutPage } from './pages/ClientHome'
import { LoginPage } from './pages/LoginPage'
import { PaymentsPage, ProgressPage, ReportsPage, SurveysPage } from './pages/OpsPages'
import { ClientDetailPage, ClientHistoryPage, WorkoutDetailPage } from './pages/HistoryPages'
import { PlanPage } from './pages/PlanPage'
import { DaySessionPage } from './pages/TrainingPages'
import { ClientsPage, RoutinesPage, TrainerHome } from './pages/TrainerHome'

function Icon({ name }: { name: 'home' | 'people' | 'routine' | 'survey' | 'history' | 'plan' | 'pay' | 'exit' }) {
  const common = { fill: 'none', stroke: 'currentColor', strokeWidth: 1.8, strokeLinecap: 'round' as const, strokeLinejoin: 'round' as const }
  if (name === 'home') {
    return <svg viewBox="0 0 24 24" aria-hidden="true"><path {...common} d="M4 11.5 12 4l8 7.5V20a1 1 0 0 1-1 1h-5v-6H10v6H5a1 1 0 0 1-1-1z" /></svg>
  }
  if (name === 'people') {
    return <svg viewBox="0 0 24 24" aria-hidden="true"><path {...common} d="M16 19v-1a4 4 0 0 0-4-4H7a4 4 0 0 0-4 4v1" /><circle {...common} cx="9.5" cy="8" r="3" /><path {...common} d="M20 19v-1a3.5 3.5 0 0 0-2.5-3.3" /><path {...common} d="M16 5.2a3 3 0 0 1 0 5.6" /></svg>
  }
  if (name === 'routine') {
    return <svg viewBox="0 0 24 24" aria-hidden="true"><path {...common} d="M7 4h10v16H7z" /><path {...common} d="M9 8h6M9 12h6M9 16h4" /></svg>
  }
  if (name === 'plan') {
    return <svg viewBox="0 0 24 24" aria-hidden="true"><path {...common} d="M5 6h14M5 12h14M5 18h9" /><circle {...common} cx="18.5" cy="18" r="1.4" /></svg>
  }
  if (name === 'pay') {
    return <svg viewBox="0 0 24 24" aria-hidden="true"><rect {...common} x="3" y="6" width="18" height="12" rx="2" /><path {...common} d="M3 10h18" /></svg>
  }
  if (name === 'survey') {
    return <svg viewBox="0 0 24 24" aria-hidden="true"><path {...common} d="M5 5h14v11H8l-3 3z" /></svg>
  }
  if (name === 'history') {
    return <svg viewBox="0 0 24 24" aria-hidden="true"><path {...common} d="M4 12a8 8 0 1 0 2.3-5.6" /><path {...common} d="M4 5v4h4" /><path {...common} d="M12 8v5l3 2" /></svg>
  }
  return <svg viewBox="0 0 24 24" aria-hidden="true"><path {...common} d="M10 5H6v14h4" /><path {...common} d="M14 12H8" /><path {...common} d="m16 8 4 4-4 4" /></svg>
}

function Shell() {
  const { ready, session, profile, signOut, error } = useAuth()
  const navigate = useNavigate()
  const { theme, toggleTheme } = useTheme()

  if (!ready) {
    return (
      <div className="login-page">
        <p className="muted">Cargando…</p>
      </div>
    )
  }

  if (!session || !profile) return <LoginPage theme={theme} onToggleTheme={toggleTheme} />

  if (profile.role === 'client' && profile.active === false) {
    return (
      <div className="login-page">
        <div className="login-card">
          <div className="login-theme">
            <ThemeToggle theme={theme} onToggle={toggleTheme} />
          </div>
          <h1>Acceso pausado</h1>
          <p className="page-lead">El Profe pausó esta cuenta. Cuando la reactive, volvés a entrar con tu usuario.</p>
          <button className="btn" type="button" onClick={() => void signOut()}>Salir</button>
        </div>
      </div>
    )
  }

  const isTrainer = profile.role === 'trainer'

  return (
    <div className={isTrainer ? 'app-shell trainer' : 'app-shell'}>
      <header className="topbar">
        <NavLink to="/" className="brand">
          <img src={brandLogo(theme)} alt="" />
          Método Bona
        </NavLink>
        <div className="top-actions">
          <ThemeToggle theme={theme} onToggle={toggleTheme} />
          <span className="who">{profile.display_name}</span>
        </div>
      </header>
      <main className="main">
        <OfflineBanner />
        {error && <p className="error">{error}</p>}
        <Routes>
          <Route path="/" element={isTrainer ? <TrainerHome /> : <ClientHome />} />
          {isTrainer && <Route path="/clientes" element={<ClientsPage />} />}
          {isTrainer && <Route path="/clientes/:clientId" element={<ClientDetailPage />} />}
          {isTrainer && <Route path="/rutinas" element={<RoutinesPage />} />}
          {isTrainer && <Route path="/plan" element={<PlanPage />} />}
          {isTrainer && <Route path="/reportes" element={<ReportsPage />} />}
          <Route path="/pagos" element={<PaymentsPage />} />
          {!isTrainer && <Route path="/rutina/:assignmentId" element={<WorkoutPage />} />}
          {!isTrainer && <Route path="/dia/:dayId" element={<DaySessionPage />} />}
          {!isTrainer && <Route path="/historial" element={<ClientHistoryPage />} />}
          {!isTrainer && <Route path="/progreso" element={<ProgressPage />} />}
          <Route path="/historial/:workoutId" element={<WorkoutDetailPage />} />
          <Route path="/encuestas" element={<SurveysPage />} />
          <Route path="*" element={<Navigate to="/" replace />} />
        </Routes>
      </main>
      <nav className="nav">
        <div className="nav-inner">
          <NavLink to="/" end><Icon name="home" />Inicio</NavLink>
          {isTrainer && <NavLink to="/clientes"><Icon name="people" />Clientes</NavLink>}
          {isTrainer && <NavLink to="/plan"><Icon name="plan" />Plan</NavLink>}
          {isTrainer && <NavLink className="nav-extra" to="/rutinas"><Icon name="routine" />Plantillas</NavLink>}
          {!isTrainer && <NavLink to="/historial"><Icon name="history" />Historial</NavLink>}
          {!isTrainer && <NavLink to="/progreso"><Icon name="routine" />Progreso</NavLink>}
          {isTrainer && <NavLink className="nav-extra" to="/reportes"><Icon name="history" />Reportes</NavLink>}
          <NavLink className={isTrainer ? 'nav-extra' : undefined} to="/pagos"><Icon name="pay" />Cuotas</NavLink>
          <NavLink to="/encuestas"><Icon name="survey" />Encuestas</NavLink>
          <button
            type="button"
            onClick={() => {
              void signOut().then(() => navigate('/', { replace: true }))
            }}
          >
            <Icon name="exit" />Salir
          </button>
        </div>
      </nav>
    </div>
  )
}

export default function App() {
  return (
    <AuthProvider>
      <Shell />
    </AuthProvider>
  )
}
