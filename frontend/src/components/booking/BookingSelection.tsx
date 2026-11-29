import { clp } from '../../lib/public-center'
import type { BookingEntry, BookingProfile } from './types'

type Props = {
  entry: BookingEntry; service: string; professional: string
  services: BookingProfile['services']; professionals: BookingProfile['professionals']
  priceFor: (service: BookingProfile['services'][number]) => number
  onEntryChange: (entry: BookingEntry) => void
  onServiceChange: (id: string) => void
  onProfessionalChange: (id: string) => void
}

export function BookingSelection(props: Props) {
  const serviceField = <div className="booking-field">
    <label htmlFor="booking-service">Servicio</label>
    <select id="booking-service" required value={props.service}
      onChange={event => props.onServiceChange(event.target.value)}>
      <option value="">Elige un servicio</option>
      {props.services.map(item => <option key={item.id} value={item.id}>
        {item.name} · {item.duration_minutes} min · {clp.format(props.priceFor(item))}
      </option>)}
    </select>
  </div>
  const professionalField = <div className="booking-field">
    <label htmlFor="booking-professional">Profesional</label>
    <select id="booking-professional" required value={props.professional}
      onChange={event => props.onProfessionalChange(event.target.value)}>
      <option value="">Elige un profesional</option>
      {props.professionals.map(item => <option key={item.id} value={item.id}>{item.name}</option>)}
    </select>
  </div>

  return (
    <fieldset className="booking-step">
      <legend>1. Servicio o profesional</legend>
      <p className="booking-mode-question">¿Cómo quieres comenzar tu reserva?</p>
      <div className="booking-mode" role="group" aria-label="Deseas reservar por:">
        <label><input type="radio" name="booking-entry" value="service" checked={props.entry === 'service'}
          onChange={() => props.onEntryChange('service')} /> Por servicio</label>
        <label><input type="radio" name="booking-entry" value="professional" checked={props.entry === 'professional'}
          onChange={() => props.onEntryChange('professional')} /> Por profesional</label>
      </div>
      <div className="booking-fields">
        {props.entry === 'professional' ? <>{professionalField}{props.professional && serviceField}</>
          : <>{serviceField}{props.service && professionalField}</>}
      </div>
    </fieldset>
  )
}
