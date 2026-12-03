import { useMemo, useState } from 'react'
import { ChevronDown, ChevronRight, Layers, Printer, Search, ZoomIn } from 'lucide-react'
import type { HojaVida } from '../lib/planData'
import { Button, Card, EmptyState, Input, Modal, Pill, Select } from './ui'

export function HojaVidaViewer({ hv }: { hv: HojaVida }) {
  const [selectedSection, setSelectedSection] = useState('')
  const [search, setSearch] = useState('')
  const [collapsed, setCollapsed] = useState<Record<string, boolean>>({})
  const [photoOpen, setPhotoOpen] = useState(false)

  const q = search.trim().toLowerCase()

  const filteredSections = useMemo(() => {
    return hv.secciones
      .filter(sec => !selectedSection || sec.title === selectedSection)
      .map(sec => {
        if (!q) return sec
        if (sec.title.toLowerCase().includes(q)) return sec
        const comps = sec.components.filter(
          c =>
            c.name.toLowerCase().includes(q) ||
            c.specs.some(s => s.label.toLowerCase().includes(q) || s.value.toLowerCase().includes(q)) ||
            c.notes.some(n => n.toLowerCase().includes(q)),
        )
        return { ...sec, components: comps }
      })
      .filter(sec => sec.components.length > 0)
  }, [hv.secciones, selectedSection, q])

  const totalComponents = useMemo(
    () => hv.secciones.reduce((sum, s) => sum + s.components.length, 0),
    [hv.secciones],
  )

  const toggleSec = (title: string) =>
    setCollapsed(prev => ({ ...prev, [title]: !prev[title] }))

  return (
    <div className="space-y-5">
      {/* Header card: photo + Datos del equipo + Especificaciones generales */}
      <Card
        title={
          <span className="flex items-center gap-2">
            <span>Hoja de vida · {hv.docCode}</span>
            {hv.category && <Pill tone="teal">{hv.category}</Pill>}
          </span>
        }
        actions={
          <Button variant="secondary" icon={Printer} className="h-8 print:hidden" onClick={() => window.print()}>
            Imprimir
          </Button>
        }
      >
        <div className="p-5 grid md:grid-cols-[240px_1fr] gap-5 items-start">
          {/* Machine photo */}
          <div>
            {hv.photo ? (
              <button
                type="button"
                onClick={() => setPhotoOpen(true)}
                className="group relative block w-full aspect-[4/3] rounded-xl overflow-hidden bg-stone-100 ring-1 ring-line cursor-pointer"
                title="Ampliar foto del equipo"
              >
                <img
                  src={hv.photo}
                  alt={hv.title || hv.machineName}
                  loading="lazy"
                  className="w-full h-full object-cover group-hover:scale-[1.02] transition-transform"
                />
                <span className="absolute bottom-2 right-2 w-7 h-7 rounded-lg bg-stone-900/65 text-white grid place-items-center opacity-85 group-hover:opacity-100">
                  <ZoomIn size={14} />
                </span>
              </button>
            ) : (
              <div className="w-full aspect-[4/3] rounded-xl bg-stone-100 ring-1 ring-line grid place-items-center text-xs text-muted">
                Sin foto registrada
              </div>
            )}
            <p className="text-[11px] text-muted mt-2 text-center">
              {hv.secciones.length} secciones · {totalComponents} componentes
            </p>
          </div>

          {/* Datos + Especificaciones */}
          <div className="space-y-4 min-w-0">
            <div>
              <h3 className="text-xs font-semibold uppercase tracking-wider text-muted mb-2.5">Datos del equipo</h3>
              <dl className="grid grid-cols-2 sm:grid-cols-3 gap-x-4 gap-y-3">
                {hv.datosEquipo.map((item, idx) => (
                  <div key={`${item.label}-${idx}`}>
                    <dt className="text-[11px] text-muted">{item.label}</dt>
                    <dd className="text-sm font-medium mt-0.5 whitespace-pre-line">{item.value}</dd>
                  </div>
                ))}
              </dl>
            </div>

            {hv.especificacionesGenerales.length > 0 && (
              <div className="pt-4 border-t border-line-soft">
                <h3 className="text-xs font-semibold uppercase tracking-wider text-muted mb-2.5">
                  Especificaciones generales
                </h3>
                <dl className="grid sm:grid-cols-2 gap-x-4 gap-y-3">
                  {hv.especificacionesGenerales.map((item, idx) => (
                    <div
                      key={`${item.label}-${idx}`}
                      className={item.value.length > 70 ? 'sm:col-span-2' : ''}
                    >
                      <dt className="text-[11px] text-muted">{item.label}</dt>
                      <dd className="text-sm text-ink-soft mt-0.5 whitespace-pre-line">{item.value}</dd>
                    </div>
                  ))}
                </dl>
              </div>
            )}
          </div>
        </div>
      </Card>

      {/* Sections & components navigator */}
      <Card
        title={
          <span className="flex items-center gap-2">
            <Layers size={15} className="text-brand" />
            <span>Secciones y componentes ({filteredSections.length})</span>
          </span>
        }
      >
        <div className="p-4 border-b border-line-soft bg-subtle/60 grid sm:grid-cols-[1fr_260px] gap-2.5 print:hidden">
          <div className="relative">
            <Search size={15} className="absolute left-3 top-1/2 -translate-y-1/2 text-muted pointer-events-none" />
            <Input
              value={search}
              onChange={e => setSearch(e.target.value)}
              placeholder="Buscar componente, marca, referencia, voltaje…"
              className="pl-9 h-9 text-[13px]"
              aria-label="Buscar en hoja de vida"
            />
          </div>
          <Select
            value={selectedSection}
            onChange={e => setSelectedSection(e.target.value)}
            className="h-9 text-[13px]"
            aria-label="Ir a sección"
          >
            <option value="">Todas las secciones ({hv.secciones.length})</option>
            {hv.secciones.map(s => (
              <option key={s.title} value={s.title}>
                {s.title} ({s.components.length})
              </option>
            ))}
          </Select>
        </div>

        {filteredSections.length === 0 ? (
          <EmptyState title="Sin coincidencias" text="Prueba con otro término o quita el filtro de sección." />
        ) : (
          <div className="divide-y divide-line-soft">
            {filteredSections.map(sec => {
              const isCollapsed = Boolean(collapsed[sec.title]) && !q && !selectedSection
              return (
                <div key={sec.title} className="p-4 sm:p-5">
                  <button
                    type="button"
                    onClick={() => toggleSec(sec.title)}
                    className="w-full flex items-center justify-between gap-2 text-left cursor-pointer group"
                    aria-expanded={!isCollapsed}
                  >
                    <span className="flex items-center gap-2 min-w-0">
                      {isCollapsed ? (
                        <ChevronRight size={16} className="text-muted shrink-0" />
                      ) : (
                        <ChevronDown size={16} className="text-brand shrink-0" />
                      )}
                      <span className="text-sm font-semibold text-ink group-hover:text-brand transition-colors">
                        {sec.title}
                      </span>
                    </span>
                    <span className="text-xs text-muted shrink-0">
                      {sec.components.length} {sec.components.length === 1 ? 'componente' : 'componentes'}
                    </span>
                  </button>

                  {!isCollapsed && (
                    <div className="mt-3.5 grid sm:grid-cols-2 gap-3">
                      {sec.components.map((comp, ci) => (
                        <div
                          key={`${comp.name}-${ci}`}
                          className="rounded-lg bg-subtle/70 ring-1 ring-line-soft p-3.5"
                        >
                          <div className="flex items-start justify-between gap-2 mb-2">
                            <h4 className="text-[13px] font-semibold text-ink leading-snug">{comp.name}</h4>
                            {comp.quantity && (
                              <span className="px-1.5 py-0.5 rounded bg-brand-tint text-brand text-[11px] font-semibold shrink-0">
                                Cant. {comp.quantity}
                              </span>
                            )}
                          </div>
                          {comp.specs.length > 0 && (
                            <dl className="grid grid-cols-2 gap-x-3 gap-y-1.5 text-xs">
                              {comp.specs.map((sp, si) => (
                                <div key={`${sp.label}-${si}`} className={sp.value.length > 34 ? 'col-span-2' : ''}>
                                  <dt className="text-[11px] text-muted leading-tight">{sp.label}</dt>
                                  <dd className="text-ink-soft font-medium whitespace-pre-line break-words">{sp.value}</dd>
                                </div>
                              ))}
                            </dl>
                          )}
                          {comp.notes.length > 0 && (
                            <ul className="mt-2 pt-2 border-t border-line-soft space-y-1 text-xs text-ink-soft">
                              {comp.notes.map((n, ni) => (
                                <li key={ni} className="whitespace-pre-line">{n}</li>
                              ))}
                            </ul>
                          )}
                        </div>
                      ))}
                    </div>
                  )}
                </div>
              )
            })}
          </div>
        )}
      </Card>

      {/* Lightbox photo modal */}
      <Modal open={photoOpen} title={hv.title || hv.machineName} onClose={() => setPhotoOpen(false)} wide>
        {hv.photo && (
          <img src={hv.photo} alt={hv.title || hv.machineName} className="w-full rounded-xl object-contain max-h-[75vh]" />
        )}
      </Modal>
    </div>
  )
}
