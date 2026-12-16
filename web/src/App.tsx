import { lazy, Suspense, type ReactNode } from 'react'
import { Navigate, Route, Routes } from 'react-router-dom'
import { homePathFor, useAuth, type Role } from './lib/auth'
import { AppShell } from './components/AppShell'
import { Spinner } from './components/ui'

const LoginPage = lazy(() => import('./pages/LoginPage').then(m => ({ default: m.LoginPage })))
const PublicReportPage = lazy(() => import('./pages/PublicReportPage').then(m => ({ default: m.PublicReportPage })))
const ReportPage = lazy(() => import('./pages/ReportPage').then(m => ({ default: m.ReportPage })))
const OrdersPage = lazy(() => import('./pages/OrdersPage').then(m => ({ default: m.OrdersPage })))
const MachinesPage = lazy(() => import('./pages/MachinesPage').then(m => ({ default: m.MachinesPage })))
const MachineDetailPage = lazy(() => import('./pages/MachineDetailPage').then(m => ({ default: m.MachineDetailPage })))
const LabelsPage = lazy(() => import('./pages/LabelsPage').then(m => ({ default: m.LabelsPage })))
const CalendarPage = lazy(() => import('./pages/CalendarPage').then(m => ({ default: m.CalendarPage })))
const ChecklistDiarioPage = lazy(() => import('./pages/ChecklistDiarioPage').then(m => ({ default: m.ChecklistDiarioPage })))
const ActivitiesPage = lazy(() => import('./pages/ActivitiesPage').then(m => ({ default: m.ActivitiesPage })))
const DashboardPage = lazy(() => import('./pages/DashboardPage').then(m => ({ default: m.DashboardPage })))
const CategoriesPage = lazy(() => import('./pages/CategoriesPage').then(m => ({ default: m.CategoriesPage })))
const TechniciansPage = lazy(() => import('./pages/TechniciansPage').then(m => ({ default: m.TechniciansPage })))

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
    <Suspense fallback={<Spinner />}>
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
    </Suspense>
  )
}
