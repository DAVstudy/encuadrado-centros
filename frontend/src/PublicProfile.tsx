import type { ReactNode } from 'react'
import type { PublicProfileData } from './public-profile-types'
import { PublicHeader } from './PublicHeader'
import { PublicHero } from './PublicHero'
import { ServicesSection } from './ServicesSection'
import { ProfessionalsSection } from './ProfessionalsSection'

export type { PublicProfileData } from './public-profile-types'

type Props = {
  profile: PublicProfileData | null
  failed?: boolean
  formatPrice: (price: number) => string
  children?: ReactNode
}

export function PublicProfile({ profile, failed = false, formatPrice, children }: Props) {
  return (
    <div className="public-profile">
      <a className="public-skip-link" href="#contenido">Saltar al contenido</a>
      <PublicHeader name={profile?.name ?? 'Encuadrado Centros'} showSections={profile !== null} />
      <main id="contenido" tabIndex={-1}>
        {profile ? <>
          <PublicHero profile={profile} />
          <ServicesSection services={profile.services} formatPrice={formatPrice} />
          <ProfessionalsSection professionals={profile.professionals} />
          <section id="reservar" className="public-booking public-container" aria-labelledby="booking-title">
            <div className="public-booking-heading">
              <h2 id="booking-title">Agenda tu próxima cita</h2>
              <p>Elige por servicio o por profesional y consulta los horarios disponibles.</p>
            </div>
            <div className="public-booking-form">{children}</div>
          </section>
        </> : <section className="public-container public-status">
          <h1>Encuadrado Centros</h1>
          {failed
            ? <p role="alert">No se pudo cargar el perfil del centro. Recarga la página para volver a intentarlo.</p>
            : <p role="status">Cargando el perfil del centro…</p>}
        </section>}
      </main>
      <footer className="public-footer">
        <p>{profile?.name ?? 'Encuadrado Centros'}</p>
        <a href="/agenda">Acceso Profesionales</a>
      </footer>
    </div>
  )
}
