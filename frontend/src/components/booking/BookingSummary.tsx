import { BookingDetails } from './BookingDetails'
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
      <BookingDetails serviceName={service?.name} professionalName={professional?.name}
        day={day} start={start} durationMinutes={service?.duration_minutes} price={price} />
    </aside>
  )
}
