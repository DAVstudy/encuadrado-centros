import { clp } from '../../lib/public-center'
import type { BookingProfile } from './types'

type Props = {
  service?: BookingProfile['services'][number]
  professional?: BookingProfile['professionals'][number]
  day: string; start: string; price?: number
}

export function BookingSummary({ service, professional, day, start, price }: Props) {
  return (
    <aside className="booking-summary" aria-labelledby="booking-summary-title">
      <h2 id="booking-summary-title">Resumen de tu cita</h2>
      <dl>
        <div><dt>Servicio</dt><dd>{service?.name ?? 'Sin seleccionar'}</dd></div>
        <div><dt>Profesional</dt><dd>{professional?.name ?? 'Sin seleccionar'}</dd></div>
        <div><dt>Fecha</dt><dd>{day ? day.split('-').reverse().join('/') : 'Sin seleccionar'}</dd></div>
        <div><dt>Hora</dt><dd>{start ? start.slice(11) : 'Sin seleccionar'}</dd></div>
        {service && <div><dt>Duración</dt><dd>{service.duration_minutes} min</dd></div>}
        <div className="booking-summary-price"><dt>Precio</dt>
          <dd>{price !== undefined ? clp.format(price) : 'Elige un servicio'}</dd>
        </div>
      </dl>
    </aside>
  )
}
