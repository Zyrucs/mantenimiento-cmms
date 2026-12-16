import { Link, useParams } from 'react-router-dom'
import { Moon, Sun } from 'lucide-react'
import { ReportForm } from '../components/ReportForm'
import { Logo } from '../components/AppShell'
import { useTheme } from '../lib/theme'

// Public page for operators (no login), also reached from machine QR codes.
export function PublicReportPage() {
  const { machineCode } = useParams()
  const { theme, toggle } = useTheme()
  return (
    <div className="min-h-full">
      <header className="sticky top-0 z-30 bg-sidebar text-white border-b border-white/10 shadow-sm">
        <div className="max-w-[720px] mx-auto px-4 h-[68px] flex items-center justify-between">
          <Logo inverted />
          <div className="flex items-center gap-2">
            <button
              type="button"
              onClick={toggle}
              aria-label={theme === 'dark' ? 'Cambiar a modo claro' : 'Cambiar a modo oscuro'}
              title={theme === 'dark' ? 'Modo claro' : 'Modo oscuro'}
              className="w-9 h-9 inline-grid place-items-center rounded-lg bg-white/10 text-white ring-1 ring-white/20 hover:bg-white/20 transition-colors cursor-pointer"
            >
              {theme === 'dark' ? <Sun size={16} /> : <Moon size={16} />}
            </button>
            <Link to="/login" className="h-9 px-3.5 inline-flex items-center rounded-lg text-[13px] font-medium bg-white/12 text-white ring-1 ring-white/20 hover:bg-white/20 transition-colors">Ingresar</Link>
          </div>
        </div>
      </header>
      <main className="max-w-[720px] mx-auto px-4 py-8 sm-page-in">
        <h1 className="text-2xl font-semibold tracking-tight">Reportar falla</h1>
        <p className="text-muted mt-1 mb-6">Mantenimiento recibe el aviso apenas lo envíes.</p>
        <ReportForm initialMachineCode={machineCode} />
      </main>
    </div>
  )
}
