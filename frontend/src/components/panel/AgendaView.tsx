import { useState } from 'react'
import type { AgendaViewProps } from './types'
import { publicCenterPath } from '../../lib/public-center'
import { AppointmentTable } from './AppointmentTable'
import { StaffLayout } from './StaffLayout'
import { SessionIdentity } from './SessionIdentity'
import { PanelNavigation, type PanelView } from './PanelNavigation'

export function AgendaView({ account, appointments, loadFailed, leaving, logoutFailed, cancelling,
  cancelError, canCancel, onLogout, onCancel, onReschedule, actionsDisabled, rescheduleEditor,
  rescheduleMessage, centerEditor, catalogEditor }: AgendaViewProps) {
  const [selectedView, setSelectedView] = useState<PanelView>('appointments')
  const canViewCenter = account?.role === 'admin' || account?.role === 'limited'
  const activeView: PanelView = canViewCenter ? selectedView : 'appointments'
  return <StaffLayout>
    <main className="staff-main staff-agenda">
      <div className="staff-page-heading">
        <div><p className="staff-eyebrow">Panel del centro</p><h1>Agenda interna</h1></div>
        {account && <button className="staff-button staff-button-quiet" type="button" disabled={leaving} onClick={onLogout}>
          {leaving ? 'Cerrando sesión…' : 'Cerrar sesión'}
        </button>}
      </div>
      <div className="staff-workspace">
        {account && <aside className="staff-sidebar" aria-label="Sesión y navegación">
          <SessionIdentity account={account} />
          <PanelNavigation canViewCenter={canViewCenter} activeView={activeView} onSelect={setSelectedView} />
        </aside>}
        <div className="staff-view-content">
          {logoutFailed && <p role="alert" className="staff-alert">No se pudo cerrar sesión. Vuelve a intentarlo.</p>}
          <section className="staff-card staff-appointments staff-view-panel" hidden={activeView !== 'appointments'} aria-labelledby="appointments-heading">
            <h2 id="appointments-heading">Citas</h2>
            {loadFailed ? <p role="alert" className="staff-alert">No se pudo cargar la agenda. Recarga la página para volver a intentarlo.</p>
              : appointments === null ? <p role="status">Cargando la agenda…</p>
              : appointments.length === 0 ? <p>No hay citas para mostrar.</p>
              : <AppointmentTable account={account} appointments={appointments} cancelling={cancelling}
                canCancel={canCancel} onCancel={onCancel} onReschedule={onReschedule} actionsDisabled={actionsDisabled} />}
            {rescheduleMessage && <p role="status" className="staff-alert">{rescheduleMessage}</p>}
            {rescheduleEditor}
          </section>
          {cancelError && <p role="alert" className="staff-alert">{cancelError}</p>}
          {canViewCenter && <div className="staff-editors">
            <div className="staff-view-panel" hidden={activeView !== 'settings'}>{centerEditor}</div>
            <div className="staff-view-panel" hidden={activeView !== 'services'}>{catalogEditor}</div>
          </div>}
        </div>
      </div>
      <p className="staff-return"><a href={publicCenterPath}>Volver al perfil público</a></p>
    </main>
  </StaffLayout>
}
