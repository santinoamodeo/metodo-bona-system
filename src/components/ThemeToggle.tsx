import { useState } from 'react'
import { applyTheme, readTheme, type Theme } from '../lib/theme'

export function useTheme() {
  const [theme, setTheme] = useState<Theme>(readTheme)

  function toggleTheme() {
    const next = theme === 'dark' ? 'light' : 'dark'
    applyTheme(next)
    setTheme(next)
  }

  return { theme, toggleTheme }
}

export function ThemeToggle({ theme, onToggle }: { theme: Theme; onToggle: () => void }) {
  return (
    <button className="theme-toggle" type="button" onClick={onToggle}>
      {theme === 'dark' ? 'Modo claro' : 'Modo oscuro'}
    </button>
  )
}

export function brandLogo(theme: Theme) {
  return theme === 'light' ? '/logo-blanco.jpg' : '/logo-negro.jpg'
}
