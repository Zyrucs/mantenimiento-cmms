import { Suspense, useState } from 'react'
import { NavLink, Outlet, useLocation } from 'react-router-dom'
import {
  CalendarDays, ClipboardCheck, ClipboardList, Cog, LayoutDashboard, ListChecks, LogOut, Menu, Moon, Sun, Tags, TriangleAlert, Users, X,
  type LucideIcon,
} from 'lucide-react'
import { useAuth, type Role } from '../lib/auth'
import { useTheme } from '../lib/theme'
import { Spinner } from './ui'
import gilpaLogo from '../assets/logo-gilpa.png'
import gilpaLogoWhite from '../assets/logo-gilpa-white.png'

interface NavItem { to: string; label: string; icon: LucideIcon; roles: Role[] }

const MAIN: NavItem[] = [
  { to: '/dashboard', label: 'Dashboard', icon: LayoutDashboard, roles: ['JEFE'] },
  { to: '/ordenes', label: 'Órdenes', icon: ClipboardList, roles: ['JEFE', 'TECNICO'] },
  { to: '/maquinas', label: 'Máquinas', icon: Cog, roles: ['JEFE', 'TECNICO'] },
  { to: '/calendario', label: 'Calendario', icon: CalendarDays, roles: ['JEFE', 'TECNICO'] },
  { to: '/checklist', label: 'Checklist diario', icon: ClipboardCheck, roles: ['JEFE', 'TECNICO'] },
  { to: '/actividades', label: 'Actividades', icon: ListChecks, roles: ['JEFE', 'TECNICO'] },
]
const ADMIN: NavItem[] = [
  { to: '/categorias', label: 'Categorías', icon: Tags, roles: ['JEFE'] },
  { to: '/tecnicos', label: 'Técnicos', icon: Users, roles: ['JEFE'] },
]

/** Grupo Gilpa logo with the product name. `large` is for login; `inverted` is for dark brand surfaces. */
export function Logo({ large = false, inverted = false }: { large?: boolean; inverted?: boolean }) {
  return (
    <div className={`flex flex-col ${large ? 'items-center gap-2' : 'items-start gap-1 px-2'}`}>
      <img src={inverted ? gilpaLogoWhite : gilpaLogo} alt="Grupo Gilpa" width={480} height={102}
        className={large ? 'h-10 w-auto' : 'h-7 w-auto'} />
      <span className={`font-medium tracking-tight ${inverted ? 'text-white/75' : 'text-muted'} ${large ? 'text-sm' : 'text-[11.5px]'}`}>
        SistMaint · Mantenimiento
      </span>
    </div>
  )
}

const initials = (name: string) => name.split(/\s+/).filter(Boolean).slice(0, 2).map(w => w[0]).join('').toUpperCase()

export function AppShell() {
  const { profile, signOut } = useAuth()
  const { theme, toggle } = useTheme()
  const { pathname } = useLocation()
  const [menuOpen, setMenuOpen] = useState(false)
  const role = profile?.role
  const main = MAIN.filter(i => role && i.roles.includes(role))
  const admin = ADMIN.filter(i => role && i.roles.includes(role))

  const link = (i: NavItem) => (
    <NavLink
      key={i.to} to={i.to} onClick={() => setMenuOpen(false)}
      className={({ isActive }) =>
        `flex items-center gap-2.5 px-2.5 h-9 rounded-lg text-[13.5px] transition-colors ${
          isActive
            ? 'bg-white/15 text-white dark:bg-brand/15 dark:text-[#7ce2ef] font-medium ring-1 ring-inset ring-white/12 dark:ring-brand/25'
            : 'text-white/75 hover:bg-white/10 hover:text-white'}`}
    >
      {({ isActive }) => (<>
        <i.icon size={17} strokeWidth={isActive ? 2.2 : 1.8} className={isActive ? 'text-white dark:text-brand' : 'text-white/60'} aria-hidden />
        {i.label}
      </>)}
    </NavLink>
  )

  const sidebar = (
    <div className="flex flex-col h-full">
      <Logo inverted />
      <NavLink to="/reportar" onClick={() => setMenuOpen(false)}
        className="mt-5 mx-0.5 flex items-center justify-center gap-2 h-9 rounded-lg bg-white text-[#072d39] dark:bg-brand dark:text-[#041a21] text-[13px] font-semibold shadow-sm hover:bg-white/90 dark:hover:bg-brand-hover transition-colors">
        <TriangleAlert size={16} aria-hidden /> Reportar falla
      </NavLink>
      <nav className="flex-1 mt-5 space-y-5" aria-label="Principal">
        <div className="space-y-0.5">{main.map(link)}</div>
        {admin.length > 0 && (
          <div>
            <p className="px-2.5 mb-1.5 text-[11px] font-medium text-white/50 uppercase tracking-wider">Administración</p>
            <div className="space-y-0.5">{admin.map(link)}</div>
          </div>
        )}
      </nav>
      <button
        type="button"
        onClick={toggle}
        className="mb-3 flex items-center gap-2.5 px-2.5 h-9 rounded-lg text-[13px] font-medium text-white/80 hover:bg-white/10 hover:text-white transition-colors cursor-pointer"
        aria-label={theme === 'dark' ? 'Cambiar a modo claro' : 'Cambiar a modo oscuro'}
      >
        {theme === 'dark' ? <Sun size={16} aria-hidden /> : <Moon size={16} aria-hidden />}
        <span>{theme === 'dark' ? 'Modo claro' : 'Modo oscuro'}</span>
      </button>
      {profile && (
        <div className="flex items-center gap-2.5 px-1.5 pt-3 border-t border-white/15">
          <span className="w-8 h-8 rounded-full bg-white/15 text-white dark:bg-brand/15 dark:text-[#7ce2ef] text-xs font-semibold grid place-items-center shrink-0">
            {initials(profile.full_name)}
          </span>
          <div className="min-w-0 flex-1">
            <p className="text-[13px] font-medium text-white truncate">{profile.full_name}</p>
            <p className="text-[11px] text-white/65">{profile.role === 'JEFE' ? 'Jefe de Mantenimiento' : 'Técnico'}</p>
          </div>
          <button onClick={signOut} aria-label="Cerrar sesión" title="Cerrar sesión"
            className="w-8 h-8 rounded-lg grid place-items-center text-white/70 hover:bg-white/10 hover:text-white cursor-pointer">
            <LogOut size={16} />
          </button>
        </div>
      )}
    </div>
  )

  return (
    <div className="min-h-full flex bg-canvas">
      <aside className="hidden md:block w-[236px] shrink-0 px-3.5 py-5 sticky top-0 h-screen bg-sidebar border-r border-white/10 text-white">{sidebar}</aside>

      <div className="flex-1 min-w-0 flex flex-col bg-canvas">
        <header className="md:hidden sticky top-0 z-30 flex items-center justify-between bg-sidebar text-white border-b border-white/10 px-4 h-[68px]">
          <Logo inverted />
          <div className="flex items-center gap-1">
            <button type="button" onClick={toggle} aria-label={theme === 'dark' ? 'Cambiar a modo claro' : 'Cambiar a modo oscuro'}
              className="w-10 h-10 rounded-lg text-white/85 hover:bg-white/10 grid place-items-center cursor-pointer">
              {theme === 'dark' ? <Sun size={18} /> : <Moon size={18} />}
            </button>
            <button onClick={() => setMenuOpen(true)} aria-label="Abrir menú"
              className="w-10 h-10 rounded-lg text-white hover:bg-white/10 grid place-items-center cursor-pointer">
              <Menu size={20} />
            </button>
          </div>
        </header>
        {menuOpen && (
          <div className="md:hidden fixed inset-0 z-40 bg-black/50 backdrop-blur-[2px]" onClick={() => setMenuOpen(false)}>
            <aside className="absolute left-0 top-0 bottom-0 w-[272px] bg-sidebar border-r border-white/10 text-white px-3.5 py-5 shadow-pop" onClick={e => e.stopPropagation()}>
              <button onClick={() => setMenuOpen(false)} aria-label="Cerrar menú"
                className="absolute right-3 top-4 w-8 h-8 rounded-lg grid place-items-center text-white/75 hover:bg-white/10 hover:text-white cursor-pointer">
                <X size={18} />
              </button>
              {sidebar}
            </aside>
          </div>
        )}

        <main className="flex-1">
          <div key={pathname} className="w-full max-w-[1120px] mx-auto px-4 sm:px-8 py-6 sm:py-8 sm-page-in">
            <Suspense fallback={<Spinner />}>
              <Outlet />
            </Suspense>
          </div>
        </main>
      </div>
    </div>
  )
}
