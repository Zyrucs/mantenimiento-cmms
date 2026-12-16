import { useState, type FormEvent } from 'react'
import { Link, Navigate } from 'react-router-dom'
import { Moon, Sun } from 'lucide-react'
import { homePathFor, useAuth } from '../lib/auth'
import { useTheme } from '../lib/theme'
import { Button, Field, Input } from '../components/ui'
import { Logo } from '../components/AppShell'

export function LoginPage() {
  const { profile, loading, signIn } = useAuth()
  const { theme, toggle } = useTheme()
  const [email, setEmail] = useState('')
  const [password, setPassword] = useState('')
  const [error, setError] = useState<string | null>(null)
  const [busy, setBusy] = useState(false)

  if (!loading && profile) return <Navigate to={homePathFor(profile.role)} replace />

  const onSubmit = async (e: FormEvent) => {
    e.preventDefault()
    setBusy(true)
    setError(await signIn(email.trim(), password))
    setBusy(false)
  }

  return (
    <div className="min-h-full grid place-items-center px-4 py-10 relative">
      <button
        type="button"
        onClick={toggle}
        aria-label={theme === 'dark' ? 'Cambiar a modo claro' : 'Cambiar a modo oscuro'}
        className="absolute top-4 right-4 inline-flex items-center gap-1.5 h-9 px-3 rounded-lg bg-surface ring-1 ring-line text-xs font-medium text-ink-soft hover:bg-subtle hover:text-ink shadow-card cursor-pointer transition-colors"
      >
        {theme === 'dark' ? <Sun size={15} /> : <Moon size={15} />}
        <span>{theme === 'dark' ? 'Modo claro' : 'Modo oscuro'}</span>
      </button>
      <div className="w-full max-w-[380px] sm-card-in">
        <div className="mb-8 flex justify-center"><Logo large inverted={theme === 'dark'} /></div>

        <div className="bg-surface rounded-2xl ring-1 ring-line shadow-raised p-7">
          <h1 className="text-xl font-semibold tracking-tight">Bienvenido de nuevo</h1>
          <p className="text-muted text-sm mt-1 mb-6">Ingresa con tu cuenta de mantenimiento.</p>

          <form onSubmit={onSubmit} className="space-y-4">
            <Field label="Correo">
              <Input type="email" autoComplete="email" required value={email} onChange={e => setEmail(e.target.value)} />
            </Field>
            <Field label="Contraseña">
              <Input type="password" autoComplete="current-password" required value={password} onChange={e => setPassword(e.target.value)} />
            </Field>
            {error && <p role="alert" className="text-sm text-red-700 bg-red-50 ring-1 ring-red-600/20 dark:text-red-300 dark:bg-red-500/15 dark:ring-red-400/25 rounded-lg px-3 py-2">{error}</p>}
            <Button type="submit" className="w-full h-10" disabled={busy}>{busy ? 'Ingresando…' : 'Ingresar'}</Button>
          </form>
        </div>

        <p className="text-center text-sm text-muted mt-5">
          ¿Eres operario? <Link to="/reportar" className="text-brand font-semibold hover:underline">Reportar una falla</Link>
        </p>
      </div>
    </div>
  )
}
