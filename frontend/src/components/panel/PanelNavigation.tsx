export type PanelView = 'appointments' | 'services' | 'settings'

export function PanelNavigation({ canViewCenter, activeView, onSelect }: {
  canViewCenter: boolean
  activeView: PanelView
  onSelect: (view: PanelView) => void
}) {
  const views: { id: PanelView; label: string }[] = [
    { id: 'appointments', label: 'Citas' },
    ...(canViewCenter ? [{ id: 'services' as const, label: 'Servicios' }, { id: 'settings' as const, label: 'Configuración' }] : []),
  ]
  return <nav className="staff-navigation" aria-label="Navegación del panel">
    {views.map(view => <button key={view.id} type="button" className="staff-nav-button"
      aria-current={activeView === view.id ? 'page' : undefined} onClick={() => onSelect(view.id)}>{view.label}</button>)}
  </nav>
}
