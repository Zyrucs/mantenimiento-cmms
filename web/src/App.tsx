import { Navigate, Route, Routes } from 'react-router-dom'
import type { ReactNode } from 'react'
import { homePathFor, useAuth, type Role } from './lib/auth'
import { AppShell } from './components/AppShell'
import { Spinner } from './components/ui'
import { LoginPage } from './pages/LoginPage'
import { PublicReportPage } from './pages/PublicReportPage'
import { ReportPage } from './pages/ReportPage'
import { OrdersPage } from './pages/OrdersPage'
import { MachinesPage } from './pages/MachinesPage'
import { MachineDetailPage } from './pages/MachineDetailPage'
import { LabelsPage } from './pages/LabelsPage'
import { CalendarPage } from './pages/CalendarPage'
import { ChecklistDiarioPage } from './pages/ChecklistDiarioPage'
import { ActivitiesPage } from './pages/ActivitiesPage'
import { DashboardPage } from './pages/DashboardPage'
import { CategoriesPage } from './pages/CategoriesPage'
import { TechniciansPage } from './pages/TechniciansPage'

function RequireRole({ roles, children }: { roles: Role[]; children: ReactNode }) {
  const { loading, profile } = useAuth()
  if (loading) return <Spinner />
  if (!profile) return <Navigate to="/login" replace />
  if (!roles.includes(profile.role)) return <Navigate to={homePathFor(profile.role)} replace />
  return <>{children}</>
}

function Home() {
  const { loading, profile } = useAuth()
  if (loading) return <Spinner />
  // Operators (no login) land on the public report form.
  return <Navigate to={profile ? homePathFor(profile.role) : '/reportar'} replace />
}

const BOTH: Role[] = ['JEFE', 'TECNICO']
const JEFE: Role[] = ['JEFE']

export default function App() {
  const { profile } = useAuth()
  return (
    <Routes>
      <Route path="/" element={<Home />} />
      <Route path="/login" element={<LoginPage />} />
      {/* Logged-out users get the public form; logged-in users get it inside the app shell. */}
      {!profile && <Route path="/reportar/:machineCode?" element={<PublicReportPage />} />}

      <Route path="/etiquetas" element={<RequireRole roles={BOTH}><LabelsPage /></RequireRole>} />

      <Route element={<RequireRole roles={BOTH}><AppShell /></RequireRole>}>
        <Route path="/reportar/:machineCode?" element={<ReportPage />} />
        <Route path="/ordenes" element={<OrdersPage />} />
        <Route path="/maquinas" element={<MachinesPage />} />
        <Route path="/maquinas/:id" element={<MachineDetailPage />} />
        <Route path="/calendario" element={<CalendarPage />} />
        <Route path="/checklist" element={<ChecklistDiarioPage />} />
        <Route path="/actividades" element={<ActivitiesPage />} />
        <Route path="/dashboard" element={<RequireRole roles={JEFE}><DashboardPage /></RequireRole>} />
        <Route path="/categorias" element={<RequireRole roles={JEFE}><CategoriesPage /></RequireRole>} />
        <Route path="/tecnicos" element={<RequireRole roles={JEFE}><TechniciansPage /></RequireRole>} />
      </Route>

      <Route path="*" element={<Navigate to="/" replace />} />
    </Routes>
  )
}
