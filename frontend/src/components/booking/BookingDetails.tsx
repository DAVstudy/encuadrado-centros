import { clp } from '../../lib/public-center'

type Props = {
  serviceName?: string
  professionalName?: string
  day: string
  start: string
  end?: string
  durationMinutes?: number
  price?: number
  reservationId?: number
}

export function BookingDetails(props: Props) {
  const time = props.start ? props.start.slice(11) + (props.end ? `–${props.end.slice(11)}` : '') : 'Sin seleccionar'
  return (
    <dl className="booking-details">
      {props.reservationId !== undefined && <div><dt>Reserva</dt><dd>{props.reservationId}</dd></div>}
      <div><dt>Servicio</dt><dd>{props.serviceName ?? 'Sin seleccionar'}</dd></div>
      <div><dt>Profesional</dt><dd>{props.professionalName ?? 'Sin seleccionar'}</dd></div>
      <div><dt>Fecha</dt><dd>{props.day ? props.day.split('-').reverse().join('/') : 'Sin seleccionar'}</dd></div>
      <div><dt>Hora</dt><dd>{time}</dd></div>
      {props.durationMinutes !== undefined && <div><dt>Duración</dt><dd>{props.durationMinutes} min</dd></div>}
      <div className="booking-summary-price"><dt>Precio</dt>
        <dd>{props.price !== undefined ? clp.format(props.price) : 'Elige un servicio'}</dd>
      </div>
    </dl>
  )
}
