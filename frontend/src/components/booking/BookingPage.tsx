import { PublicHeader } from '../public-profile/PublicHeader'
import { publicCenterPath } from '../../lib/public-center'
import { BookingForm } from './BookingForm'
import type { BookingProfile } from './types'

export function BookingPage({ profile, failed = false }: { profile: BookingProfile | null; failed?: boolean }) {
  return (
    <div className="public-profile public-booking-page">
      <a className="public-skip-link" href="#contenido">Saltar al contenido</a>
      <PublicHeader name={profile?.name ?? 'Encuadrado Centros'} showSections={profile !== null}
        profileHref={publicCenterPath} bookingHref="#reservar" />
      <main id="contenido" tabIndex={-1}>
        <section id="reservar" className="public-booking public-container" aria-labelledby="booking-title">
          <div className="public-booking-heading">
            <h1 id="booking-title">Agenda tu próxima cita</h1>
            <p>Elige por servicio o por profesional y consulta los horarios disponibles.</p>
          </div>
          <div className="public-booking-form">
            {profile ? <BookingForm profile={profile} />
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
