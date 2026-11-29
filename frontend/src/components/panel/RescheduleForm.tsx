import { useEffect, useState, type FormEvent } from 'react'
import type { Appointment } from './types'

type Availability = {
  date: string; first_date: string; last_date: string; duration_minutes: number; slots: string[]
}
export type RescheduledAppointment = { id: number; starts_at: string; ends_at: string }
const errors: Record<string, string> = {
  slot_unavailable: 'La hora ya no está disponible. Selecciona otra.',
  invalid_slot: 'Selecciona una hora disponible dentro del próximo mes.',
  appointment_already_cancelled: 'Esta cita está cancelada y no se puede reagendar.',
  forbidden: 'No tienes permiso para reagendar esta cita.',
  appointment_not_found: 'La cita ya no está disponible.',
  reschedule_busy: 'El centro está procesando otro cambio. Vuelve a intentarlo.',
}

export function RescheduleForm({ appointment, onClose, onSaved }: {
  appointment: Appointment; onClose: () => void; onSaved: (value: RescheduledAppointment) => void
}) {
  const [day, setDay] = useState('')
  const [start, setStart] = useState('')
  const [availability, setAvailability] = useState<Availability | null>(null)
  const [loading, setLoading] = useState(true)
  const [pending, setPending] = useState(false)
  const [message, setMessage] = useState('')
  const [refresh, setRefresh] = useState(0)

  useEffect(() => {
    const controller = new AbortController()
    setLoading(true)
    const query = day ? `?date=${encodeURIComponent(day)}` : ''
    void fetch(`/api/appointments/${appointment.id}/availability${query}`, { signal: controller.signal })
      .then(async response => {
        if (response.status === 401) return window.location.replace('/iniciar-sesion')
        const data = await response.json()
        if (controller.signal.aborted) return
        if (!response.ok) {
          setAvailability(null)
          setMessage(errors[data.error] ?? 'No se pudieron cargar los horarios. Vuelve a intentarlo.')
          return
        }
        setAvailability(data)
      }).catch(() => {
        if (!controller.signal.aborted) {
          setAvailability(null)
          setMessage('No se pudieron cargar los horarios. Vuelve a intentarlo.')
        }
      }).finally(() => { if (!controller.signal.aborted) setLoading(false) })
    return () => controller.abort()
  }, [appointment.id, day, refresh])

  async function save(event: FormEvent<HTMLFormElement>) {
    event.preventDefault()
    if (pending || loading || !availability?.slots.includes(start)) return
    setPending(true)
    setMessage('')
    try {
      const response = await fetch(`/api/appointments/${appointment.id}/reschedule`, {
        method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ starts_at: start }),
      })
      if (response.status === 401) return window.location.replace('/iniciar-sesion')
      const data = await response.json()
      if (response.ok) {
        onSaved(data)
      } else {
        setMessage(errors[data.error] ?? 'No se pudo reagendar la cita. Vuelve a intentarlo.')
        if (response.status === 409 || response.status === 400) {
          setStart('')
          setRefresh(value => value + 1)
        }
      }
    } catch {
      setMessage('No se pudo confirmar el cambio. Recarga la página para comprobar la agenda.')
    } finally {
      setPending(false)
    }
  }

  return <section className="staff-reschedule" aria-labelledby="reschedule-heading">
    <h3 id="reschedule-heading">Reagendar cita de {appointment.patient_name}</h3>
    <p>{appointment.service_name} · {appointment.professional_name}. Hora actual: {appointment.starts_at.replace('T', ' ')}.</p>
    <p>Se conservan el servicio, su duración, el valor y las condiciones aceptadas.</p>
    <form onSubmit={save} aria-busy={pending || loading}>
      <fieldset disabled={pending}>
        <legend>Nueva fecha y hora</legend>
        {availability && <>
          <p><label>Fecha <input type="date" required min={availability.first_date} max={availability.last_date}
            value={day || availability.date} onChange={event => { setDay(event.target.value); setStart(''); setMessage('') }} /></label></p>
          <p>Duración: {availability.duration_minutes} minutos.</p>
          <p><label>Hora disponible <select required value={start} disabled={loading}
            onChange={event => setStart(event.target.value)}>
            <option value="">Selecciona una hora</option>
            {!loading && availability.slots.map(slot => <option key={slot} value={slot}>{slot.slice(11)}</option>)}
          </select></label></p>
          {!loading && availability.slots.length === 0 && <p>No hay horarios disponibles para esta fecha.</p>}
        </>}
        {loading && <p role="status">Cargando horarios…</p>}
        {message && <p role="alert" className="staff-alert">{message}</p>}
        <div className="staff-appointment-actions">
          <button className="staff-button" type="submit" disabled={loading || !start || !availability?.slots.includes(start)}>
            {pending ? 'Guardando…' : 'Guardar nuevo horario'}</button>
          {!loading && <button className="staff-button staff-button-quiet" type="button"
            onClick={() => { setStart(''); setMessage(''); setRefresh(value => value + 1) }}>Actualizar horarios</button>}
          <button className="staff-button staff-button-quiet" type="button" onClick={onClose}>Volver sin cambios</button>
        </div>
      </fieldset>
    </form>
  </section>
}
