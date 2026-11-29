import type { Account, Appointment } from './types'

type Props = {
  account: Account | null
  appointments: Appointment[]
  cancelling: number | null
  canCancel: boolean
  onCancel: (id: number) => void
}

export function AppointmentTable({ account, appointments, cancelling, canCancel, onCancel }: Props) {
  const isAdmin = account?.role === 'admin'
  return <div className="staff-table-scroll" role="region" aria-label="Tabla de citas; desplázate horizontalmente para ver todas las columnas" tabIndex={0}>
    <table>
      <caption>{isAdmin ? 'Citas del centro' : 'Mis citas'}</caption>
      <thead><tr>
        <th scope="col">Fecha y hora</th><th scope="col">Paciente</th><th scope="col">Contacto</th>
        <th scope="col">Servicio</th>{isAdmin && <th scope="col">Profesional</th>}
        <th scope="col">Estado</th>{canCancel && <th scope="col">Acciones</th>}
      </tr></thead>
      <tbody>{appointments.map(appointment => {
        const [date, time] = appointment.starts_at.split('T')
        return <tr key={appointment.id}>
          <td><time dateTime={appointment.starts_at}>{date.split('-').reverse().join('/')} {time}</time></td>
          <td>{appointment.patient_name}</td>
          <td>{appointment.patient_email}<br />{appointment.patient_phone}</td>
          <td>{appointment.service_name}</td>
          {isAdmin && <td>{appointment.professional_name}</td>}
          <td><span className={`staff-status ${appointment.cancelled_at ? 'is-cancelled' : 'is-active'}`}>
            {appointment.cancelled_at ? 'Cancelada' : 'Vigente'}
          </span></td>
          {canCancel && <td>{appointment.cancelled_at ? '—' : <button className="staff-button staff-button-quiet"
            type="button" disabled={cancelling !== null}
            aria-label={`Cancelar la cita de ${appointment.patient_name} del ${date} ${time}`}
            onClick={() => onCancel(appointment.id)}>
            {cancelling === appointment.id ? 'Cancelando…' : 'Cancelar'}
          </button>}</td>}
        </tr>
      })}</tbody>
    </table>
  </div>
}
