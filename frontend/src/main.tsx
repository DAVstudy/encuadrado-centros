import { useEffect, useState, type FormEvent } from 'react'
import { createRoot } from 'react-dom/client'
import { Agenda, Login } from './panel'

const api = '/api/public/centro-bienestar'
const clp = new Intl.NumberFormat('es-CL', { style: 'currency', currency: 'CLP' })
type Professional = { id: number; name: string }
type Service = { id: number; name: string; price_clp: number; duration_minutes: number }
type Profile = {
  name: string; description: string; services: Service[]; professionals: Professional[]
  first_date: string; last_date: string; opens_at: string; closes_at: string
}
type Confirmation = {
  id: number; starts_at: string; ends_at: string; service_name: string
  professional_name: string; price_clp: number
}
type BookingEntry = 'service' | 'professional'

function Booking({ profile }: { profile: Profile }) {
  const [entry, setEntry] = useState<BookingEntry>('service')
  const [service, setService] = useState('')
  const [updatedPrices, setUpdatedPrices] = useState<Record<number, number>>({})
  const [professional, setProfessional] = useState('')
  const [day, setDay] = useState('')
  const [start, setStart] = useState('')
  const [contact, setContact] = useState({ patient_name: '', patient_email: '', patient_phone: '', patient_rut: '' })
  const [slots, setSlots] = useState<string[] | null>(null)
  const [availabilityError, setAvailabilityError] = useState(false)
  const [refresh, setRefresh] = useState(0)
  const [message, setMessage] = useState('')
  const [saving, setSaving] = useState(false)
  const [confirmation, setConfirmation] = useState<Confirmation | null>(null)
  const selectedService = profile.services.find(item => item.id === Number(service))
  const displayedPrice = (item: Service) => updatedPrices[item.id] ?? item.price_clp

  useEffect(() => {
    if (!service || !professional || !day) return
    const controller = new AbortController()
    const query = new URLSearchParams({ service_id: service, professional_id: professional, date: day })
    void fetch(`${api}/availability?${query}`, { signal: controller.signal })
      .then(async response => {
        if (!response.ok) throw new Error('Availability request failed')
        const data = await response.json()
        if (!controller.signal.aborted) setSlots(data.slots)
      })
      .catch(() => { if (!controller.signal.aborted) setAvailabilityError(true) })
    return () => controller.abort()
  }, [service, professional, day, refresh])

  function resetSlot() {
    setSlots(null)
    setStart('')
    setMessage('')
    setAvailabilityError(false)
  }

  function changeEntry(next: BookingEntry) {
    setEntry(next)
    setService('')
    setProfessional('')
    setDay('')
    resetSlot()
  }

  async function confirm(event: FormEvent<HTMLFormElement>) {
    event.preventDefault()
    if (saving || !selectedService || !slots?.includes(start)) return
    setSaving(true)
    setMessage('')
    try {
      const response = await fetch(`${api}/appointments`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          service_id: selectedService.id, professional_id: Number(professional), starts_at: start,
          expected_price_clp: displayedPrice(selectedService), ...contact,
        }),
      })
      const problem = response.status === 400 || response.status === 409 || response.status === 503
        ? await response.json().catch(() => null) : null
      if (problem?.error === 'price_changed') {
        setUpdatedPrices(previous => ({ ...previous, [selectedService.id]: problem.price_clp }))
        setMessage(`El precio cambió a ${clp.format(problem.price_clp)}. Revisa el nuevo precio y confirma de nuevo si estás de acuerdo.`)
      } else if (response.status === 409 || problem?.error === 'invalid_slot') {
        resetSlot()
        setMessage(problem?.reason === 'patient_overlap'
          ? 'El horario que elegiste se cruza con otra cita que ya tienes agendada. Elige un horario que no se solape; tus datos se conservan en el formulario.'
          : 'Ese horario ya no está disponible. Elige otro; tus datos de contacto se conservan en el formulario.')
        setRefresh(value => value + 1)
      } else if (problem?.error === 'invalid_selection') {
        setMessage('El servicio seleccionado ya no está disponible. Recarga la página para ver el catálogo actualizado.')
      } else if (problem?.error === 'invalid_rut') {
        setMessage('Revisa el RUT y su dígito verificador.')
      } else if (problem?.error === 'booking_unavailable') {
        setMessage('El centro no puede recibir reservas ahora. Contacta al centro; no necesitas cambiar tu RUT.')
      } else if (response.ok) {
        setConfirmation(await response.json())
      } else {
        setMessage(response.status === 400
          ? 'Revisa tus datos y el horario elegido antes de volver a intentarlo.'
          : 'No se pudo confirmar la cita. Vuelve a intentarlo.')
      }
    } catch {
      setMessage('No se recibió la respuesta del servidor. Es posible que tu cita se haya guardado.')
    } finally {
      setSaving(false)
    }
  }

  if (confirmation) return (
    <section role="status">
      <h2>Cita confirmada</h2>
      <p>Reserva n.º {confirmation.id}: {confirmation.service_name} con {confirmation.professional_name}</p>
      <p>{confirmation.starts_at.slice(0, 10).split('-').reverse().join('/')}, {confirmation.starts_at.slice(11)}–{confirmation.ends_at.slice(11)}</p>
      <p>{clp.format(confirmation.price_clp)}</p>
    </section>
  )

  if (!profile.services.length) return <p>No hay servicios disponibles para reservar.</p>

  const serviceField = (
    <p><label>Servicio{' '}
      <select required value={service} onChange={event => {
        setService(event.target.value)
        if (entry === 'service') setProfessional('')
        setDay('')
        resetSlot()
      }}>
        <option value="">Elige un servicio</option>
        {profile.services.map(item => <option key={item.id} value={item.id}>
          {item.name} · {item.duration_minutes} min · {clp.format(displayedPrice(item))}
        </option>)}
      </select>
    </label></p>
  )
  const professionalField = (
    <p><label>Profesional{' '}
      <select required value={professional} onChange={event => {
        setProfessional(event.target.value)
        if (entry === 'professional') setService('')
        setDay('')
        resetSlot()
      }}>
        <option value="">Elige un profesional</option>
        {profile.professionals.map(item => <option key={item.id} value={item.id}>{item.name}</option>)}
      </select>
    </label></p>
  )

  return (
    <form onSubmit={confirm}>
      <fieldset disabled={saving}>
        <legend>Reservar una cita</legend>
        <fieldset>
          <legend>Deseas reservar por:</legend>
          <label><input type="radio" name="booking-entry" checked={entry === 'service'}
            onChange={() => changeEntry('service')} /> Por servicio</label>{' '}
          <label><input type="radio" name="booking-entry" checked={entry === 'professional'}
            onChange={() => changeEntry('professional')} /> Por profesional</label>
        </fieldset>
        {entry === 'professional' ? <>{professionalField}{professional && serviceField}</>
          : <>{serviceField}{service && professionalField}</>}
        {service && professional && <p><label>Fecha{' '}
          <input type="date" required min={profile.first_date} max={profile.last_date} value={day}
            onChange={event => { setDay(event.target.value); resetSlot() }} />
        </label></p>}
        {day && (availabilityError ? <p role="alert">No se pudieron cargar los horarios disponibles.{' '}
          <button type="button" onClick={() => { resetSlot(); setRefresh(value => value + 1) }}>Reintentar</button>
        </p> : slots === null ? <p role="status">Cargando horarios…</p> : !slots.length
          ? <p role="status">No hay horarios disponibles para este día.</p>
          : <p><label>Hora{' '}
              <select required value={start} onChange={event => { setStart(event.target.value); setMessage('') }}>
                <option value="">Elige una hora</option>
                {slots.map(slot => <option key={slot} value={slot}>{slot.slice(11)}</option>)}
              </select>
            </label></p>)}
        {message && <p role="alert">{message}</p>}
        {start && <>
          <p><label>RUT <input required maxLength={32} placeholder="12.345.678-5" value={contact.patient_rut}
            onChange={event => setContact({ ...contact, patient_rut: event.target.value })} /></label></p>
          <p><label>Nombre <input autoComplete="name" required maxLength={120} value={contact.patient_name}
            onChange={event => setContact({ ...contact, patient_name: event.target.value })} /></label></p>
          <p><label>Correo electrónico <input type="email" autoComplete="email" required maxLength={254} value={contact.patient_email}
            onChange={event => setContact({ ...contact, patient_email: event.target.value })} /></label></p>
          <p><label>Teléfono <input type="tel" autoComplete="tel" required maxLength={40} value={contact.patient_phone}
            onChange={event => setContact({ ...contact, patient_phone: event.target.value })} /></label></p>
          <button type="submit">{saving ? 'Confirmando…' : 'Confirmar cita'}</button>
        </>}
      </fieldset>
    </form>
  )
}

function App() {
  const [profile, setProfile] = useState<Profile | null>(null)
  const [failed, setFailed] = useState(false)

  useEffect(() => {
    void fetch(api).then(async response => {
      if (!response.ok) throw new Error('Profile request failed')
      setProfile(await response.json())
    }).catch(() => setFailed(true))
  }, [])

  return (
    <main>
      <h1>{profile?.name ?? 'Encuadrado Centros'}</h1>
      <nav><a href="/agenda">Agenda interna</a></nav>
      {profile ? <>
        {profile.description && <p>{profile.description}</p>}
        <p>Horario diario: {profile.opens_at}–{profile.closes_at}</p>
        <Booking profile={profile} />
      </>
        : failed ? <p role="alert">No se pudo cargar el perfil del centro. Recarga la página para volver a intentarlo.</p>
        : <p role="status">Cargando el perfil del centro…</p>}
    </main>
  )
}

const path = window.location.pathname.replace(/\/$/, '')
createRoot(document.getElementById('root')!).render(
  path === '/agenda' ? <Agenda /> : path === '/iniciar-sesion' ? <Login /> : <App />,
)
