import type { AgendaViewProps } from './types'
import { publicCenterPath } from '../../lib/public-center'
import { AppointmentTable } from './AppointmentTable'
import { StaffLayout } from './StaffLayout'

const roleLabels = { admin: 'Administrador', member: 'Miembro', limited: 'Limitado' }

export function AgendaView({ account, appointments, loadFailed, leaving, logoutFailed, cancelling,
  cancelError, canCancel, onLogout, onCancel, editors }: AgendaViewProps) {
  return <StaffLayout>
    <main className="staff-main staff-agenda">
      <div className="staff-page-heading">
        <div><p className="staff-eyebrow">Panel del centro</p><h1>Agenda interna</h1></div>
        {account && <button className="staff-button staff-button-quiet" type="button" disabled={leaving} onClick={onLogout}>
          {leaving ? 'Cerrando sesión…' : 'Cerrar sesión'}
        </button>}
      </div>
      {account && <p className="staff-account">{account.name} · Rol: {roleLabels[account.role]}{account.role === 'limited' && ' (solo lectura)'}</p>}
      {logoutFailed && <p role="alert" className="staff-alert">No se pudo cerrar sesión. Vuelve a intentarlo.</p>}
      <section className="staff-card staff-appointments" aria-labelledby="appointments-heading">
        <h2 id="appointments-heading">Citas</h2>
        {loadFailed ? <p role="alert" className="staff-alert">No se pudo cargar la agenda. Recarga la página para volver a intentarlo.</p>
          : appointments === null ? <p role="status">Cargando la agenda…</p>
          : appointments.length === 0 ? <p>No hay citas para mostrar.</p>
          : <AppointmentTable account={account} appointments={appointments} cancelling={cancelling}
            canCancel={canCancel} onCancel={onCancel} />}
      </section>
      {cancelError && <p role="alert" className="staff-alert">{cancelError}</p>}
      {account?.role === 'admin' && <div className="staff-editors">{editors}</div>}
      <p className="staff-return"><a href={publicCenterPath}>Volver al perfil público</a></p>
    </main>
  </StaffLayout>
}
