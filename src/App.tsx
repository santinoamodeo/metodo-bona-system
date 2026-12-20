import { Navigate, NavLink, Route, Routes } from 'react-router-dom'
import { AuthProvider, useAuth } from './lib/auth'
import { ClientHome, WorkoutPage } from './pages/ClientHome'
import { LoginPage } from './pages/LoginPage'
import { SurveysPlaceholder } from './pages/SurveysPlaceholder'
import { ClientsPage, RoutinesPage, TrainerHome } from './pages/TrainerHome'

function Shell() {
  const { ready, session, profile, signOut, error } = useAuth()

  if (!ready) {
    return (
      <div className="login-page">
        <p>Cargando…</p>
      </div>
    )
  }

  if (!session || !profile) return <LoginPage />

  const isTrainer = profile.role === 'trainer'

  return (
    <div className="app-shell">
      <header className="topbar">
        <NavLink to="/" className="brand">
          <img src="/logo-negro.jpg" alt="" />
          Método Bona
        </NavLink>
        <span className="muted">{profile.display_name}</span>
      </header>
      <main className="main">
        {error && <p className="error">{error}</p>}
        <Routes>
          <Route path="/" element={isTrainer ? <TrainerHome /> : <ClientHome />} />
          {isTrainer && <Route path="/clientes" element={<ClientsPage />} />}
          {isTrainer && <Route path="/rutinas" element={<RoutinesPage />} />}
          {!isTrainer && <Route path="/rutina/:assignmentId" element={<WorkoutPage />} />}
          <Route path="/encuestas" element={<SurveysPlaceholder />} />
          <Route path="*" element={<Navigate to="/" replace />} />
        </Routes>
      </main>
      <nav className="nav">
        <NavLink to="/" end>Inicio</NavLink>
        {isTrainer && <NavLink to="/clientes">Clientes</NavLink>}
        {isTrainer && <NavLink to="/rutinas">Rutinas</NavLink>}
        <NavLink to="/encuestas">Encuestas</NavLink>
        <button type="button" onClick={() => signOut()}>Salir</button>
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
