import { useEffect, useState, type FormEvent } from 'react'
import { publicCenterApi as api, clp } from '../../lib/public-center'
import type { BookingEntry, BookingProfile as Profile } from './types'
import { BookingSelection } from './BookingSelection'
import { BookingSchedule } from './BookingSchedule'
import { BookingContact } from './BookingContact'
import { BookingSummary } from './BookingSummary'
import { BookingDetails } from './BookingDetails'
import { BookingTerms } from './BookingTerms'

type Service = Profile['services'][number]
type Confirmation = {
  id: number; starts_at: string; ends_at: string; service_name: string
  professional_name: string; price_clp: number
}

export async function parseConfirmation(response: Response, onComplete?: () => void): Promise<Confirmation> {
  const confirmation = await response.json()
  onComplete?.()
  return confirmation
}

function initialSelection(profile: Profile, search: string): { entry: BookingEntry; service: string; professional: string } {
  const empty = { entry: 'service' as const, service: '', professional: '' }
  const params = new URLSearchParams(search)
  const services = params.getAll('service_id')
  const professionals = params.getAll('professional_id')
  if (services.length + professionals.length !== 1) return empty
  const id = services[0] ?? professionals[0]
  if (!/^[1-9]\d*$/.test(id)) return empty
  if (services.length && profile.services.some(item => String(item.id) === id)) {
    return { ...empty, service: id }
  }
  if (professionals.length && profile.professionals.some(item => String(item.id) === id)) {
    return { ...empty, entry: 'professional', professional: id }
  }
  return empty
}

export function BookingForm({ profile, onComplete, search = '' }: {
  profile: Profile; onComplete?: () => void; search?: string
}) {
  const initial = initialSelection(profile, search)
  const [entry, setEntry] = useState<BookingEntry>(initial.entry)
  const [service, setService] = useState(initial.service)
  const [updatedPrices, setUpdatedPrices] = useState<Record<number, number>>({})
  const [professional, setProfessional] = useState(initial.professional)
  const [day, setDay] = useState('')
  const [start, setStart] = useState('')
  const [contact, setContact] = useState({ patient_name: '', patient_email: '', patient_phone: '', patient_rut: '' })
  const [slots, setSlots] = useState<string[] | null>(null)
  const [availabilityError, setAvailabilityError] = useState(false)
  const [refresh, setRefresh] = useState(0)
  const [message, setMessage] = useState('')
  const [saving, setSaving] = useState(false)
  const [confirmation, setConfirmation] = useState<Confirmation | null>(null)
  const [terms, setTerms] = useState({ text: profile.terms_text, version: profile.terms_version })
  const [termsAccepted, setTermsAccepted] = useState(false)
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
    if (saving || !selectedService || !slots?.includes(start) || !termsAccepted) return
    setSaving(true)
    setMessage('')
    try {
      const response = await fetch(`${api}/appointments`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          service_id: selectedService.id, professional_id: Number(professional), starts_at: start,
          expected_price_clp: displayedPrice(selectedService), ...contact,
          terms_accepted: termsAccepted, terms_version: terms.version,
        }),
      })
      const problem = response.status === 400 || response.status === 409 || response.status === 503
        ? await response.json().catch(() => null) : null
      if (problem?.error === 'terms_changed') {
        setTerms({ text: problem.terms_text, version: problem.terms_version })
        setTermsAccepted(false)
        setMessage('Los términos y condiciones cambiaron. Lee el texto actualizado y acéptalo de nuevo para confirmar; tus selecciones y datos se conservan.')
      } else if (problem?.error === 'terms_acceptance_required') {
        setTermsAccepted(false)
        setMessage('Debes leer y aceptar los términos y condiciones del centro para confirmar.')
      } else if (problem?.error === 'price_changed') {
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
        const receipt = await parseConfirmation(response, onComplete)
        setConfirmation(receipt)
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
    <BookingReceipt confirmation={confirmation} />
  )

  if (!profile.services.length) return <p>No hay servicios disponibles para reservar.</p>

  function changeService(id: string) {
    setService(id)
    if (entry === 'service') setProfessional('')
    setDay('')
    resetSlot()
  }

  function changeProfessional(id: string) {
    setProfessional(id)
    if (entry === 'professional') setService('')
    setDay('')
    resetSlot()
  }

  return (
    <form className="booking-form" onSubmit={confirm} aria-busy={saving}>
      <fieldset className="booking-flow" disabled={saving}>
        <legend className="booking-form-label">Reservar una cita</legend>
        <BookingSelection entry={entry} service={service} professional={professional}
          services={profile.services} professionals={profile.professionals} priceFor={displayedPrice}
          onEntryChange={changeEntry} onServiceChange={changeService} onProfessionalChange={changeProfessional} />
        <BookingSchedule ready={Boolean(service && professional)} day={day} firstDate={profile.first_date}
          lastDate={profile.last_date} start={start} slots={slots} availabilityError={availabilityError}
          onDayChange={value => { setDay(value); resetSlot() }}
          onSlotChange={value => { setStart(value); setMessage('') }}
          onRetry={() => { resetSlot(); setRefresh(value => value + 1) }} />
        {message && <p role="alert" className="booking-message">{message}</p>}
        <BookingContact enabled={Boolean(start)} contact={contact}
          onChange={(field, value) => setContact({ ...contact, [field]: value })} />
        {start && <BookingTerms text={terms.text} accepted={termsAccepted} onChange={setTermsAccepted} />}
      </fieldset>
      <BookingSummary service={selectedService}
        professional={profile.professionals.find(item => item.id === Number(professional))}
        day={day} start={start} price={selectedService ? displayedPrice(selectedService) : undefined} />
      {start && <div className="booking-submit">
        <button type="submit" className="public-button" disabled={saving || !termsAccepted}>{saving ? 'Confirmando…' : 'Confirmar cita'}</button>
      </div>}
    </form>
  )
}

export function BookingReceipt({ confirmation }: { confirmation: Confirmation }) {
  // Appointments stay within one local day; avoid browser-timezone conversions.
  const clockMinutes = (value: string) => Number(value.slice(11, 13)) * 60 + Number(value.slice(14, 16))
  return (
    <section role="status" className="booking-confirmation" aria-label="Detalles de la cita confirmada">
      <h2>Detalles de tu cita</h2>
      <BookingDetails reservationId={confirmation.id} serviceName={confirmation.service_name}
        professionalName={confirmation.professional_name} day={confirmation.starts_at.slice(0, 10)}
        start={confirmation.starts_at} end={confirmation.ends_at} price={confirmation.price_clp}
        durationMinutes={clockMinutes(confirmation.ends_at) - clockMinutes(confirmation.starts_at)} />
    </section>
  )
}
