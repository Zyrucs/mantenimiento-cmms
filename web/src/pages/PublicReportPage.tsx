import { Link, useParams } from 'react-router-dom'
import { ReportForm } from '../components/ReportForm'
import { Logo } from '../components/AppShell'

// Public page for operators (no login), also reached from machine QR codes.
export function PublicReportPage() {
  const { machineCode } = useParams()
  return (
    <div className="min-h-full">
      <header className="sticky top-0 z-30 bg-brand text-white border-b border-white/10 shadow-sm">
        <div className="max-w-[720px] mx-auto px-4 h-[68px] flex items-center justify-between">
          <Logo inverted />
          <Link to="/login" className="h-9 px-3.5 inline-flex items-center rounded-lg text-[13px] font-medium bg-white/12 text-white ring-1 ring-white/20 hover:bg-white/20 transition-colors">Ingresar</Link>
        </div>
      </header>
      <main className="max-w-[720px] mx-auto px-4 py-8">
        <h1 className="text-2xl font-semibold tracking-tight">Reportar falla</h1>
        <p className="text-muted mt-1 mb-6">Mantenimiento recibe el aviso apenas lo envíes.</p>
        <ReportForm initialMachineCode={machineCode} />
      </main>
    </div>
  )
}
