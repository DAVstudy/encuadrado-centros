import { useState } from 'react'
import { PublicHeader } from '../public-profile/PublicHeader'
import { bookingPath, publicCenterPath } from '../../lib/public-center'
import { BookingForm } from './BookingForm'
import type { BookingProfile } from './types'

export function BookingPage({ profile, failed = false, search = '' }: {
  profile: BookingProfile | null; failed?: boolean; search?: string
}) {
  const [completed, setCompleted] = useState(false)
  return (
    <div className="public-profile public-booking-page">
      <a className="public-skip-link" href="#contenido">Saltar al contenido</a>
      <BookingNavigation name={profile?.name ?? 'Encuadrado Centros'} showSections={profile !== null} completed={completed} />
      <main id="contenido" tabIndex={-1}>
        <section id="reservar" className="public-booking public-container" aria-labelledby="booking-title">
          <div className="public-booking-heading">
            <BookingPageHeading completed={completed} />
          </div>
          <div className="public-booking-form">
            {profile ? <BookingForm profile={profile} search={search} onComplete={() => setCompleted(true)} />
              : failed ? <p role="alert">No se pudo cargar el perfil del centro. Recarga la página para volver a intentarlo.</p>
              : <p role="status">Cargando el perfil del centro…</p>}
          </div>
        </section>
      </main>
      <footer className="public-footer">
        <p>{profile?.name ?? 'Encuadrado Centros'}</p>
        <a href={publicCenterPath}>Volver al centro</a>
      </footer>
    </div>
  )
}

export function BookingNavigation({ name, showSections, completed }: {
  name: string; showSections: boolean; completed: boolean
}) {
  return <PublicHeader name={name} showSections={showSections} profileHref={publicCenterPath}
    bookingHref={completed ? bookingPath : '#reservar'} />
}

export function BookingPageHeading({ completed }: { completed: boolean }) {
  return completed ? <>
    <h1 id="booking-title">¡Cita confirmada!</h1>
    <p>Gracias por reservar. Puedes agendar otra cita cuando quieras.</p>
    <a className="public-button" href={bookingPath}>Agendar otra cita</a>
  </> : <>
    <h1 id="booking-title">Agenda tu próxima cita</h1>
    <p>Elige por servicio o por profesional y consulta los horarios disponibles.</p>
  </>
}
