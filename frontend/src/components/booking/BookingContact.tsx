import type { PatientContact } from './types'

type Props = {
  enabled: boolean
  contact: PatientContact
  onChange: (field: keyof PatientContact, value: string) => void
}

export function BookingContact({ enabled, contact, onChange }: Props) {
  return (
    <fieldset className="booking-step">
      <legend>3. Tus datos</legend>
      {!enabled ? <p className="booking-hint">Elige una hora para completar tus datos.</p>
        : <div className="booking-fields">
          <div className="booking-field">
            <label htmlFor="patient-rut">RUT</label>
            <input id="patient-rut" required maxLength={32} placeholder="12.345.678-5" value={contact.patient_rut}
              onChange={event => onChange('patient_rut', event.target.value)} />
          </div>
          <div className="booking-field">
            <label htmlFor="patient-name">Nombre</label>
            <input id="patient-name" autoComplete="name" required maxLength={120} value={contact.patient_name}
              onChange={event => onChange('patient_name', event.target.value)} />
          </div>
          <div className="booking-field">
            <label htmlFor="patient-email">Correo electrónico</label>
            <input id="patient-email" type="email" autoComplete="email" required maxLength={254} value={contact.patient_email}
              onChange={event => onChange('patient_email', event.target.value)} />
          </div>
          <div className="booking-field">
            <label htmlFor="patient-phone">Teléfono</label>
            <input id="patient-phone" type="tel" autoComplete="tel" required maxLength={40} value={contact.patient_phone}
              onChange={event => onChange('patient_phone', event.target.value)} />
          </div>
        </div>}
    </fieldset>
  )
}
