import { useState, type ReactNode } from 'react'
import { PublicHero } from './PublicHero'
import elenaImage from './assets/elena-demo.jpg'
import mateoImage from './assets/mateo-demo.jpg'
import inesImage from './assets/ines-demo.jpg'
import logo from './assets/logo-demo.png'
import servicesIcon from './assets/icons/cuidado-de-la-salud.png'
import teamIcon from './assets/icons/equipo-medico.png'
import bookingIcon from './assets/icons/agenda.png'
import accessIcon from './assets/icons/administracion.png'

export type PublicProfileData = {
  name: string; description: string; opens_at: string; closes_at: string
  services: { id: number; name: string; price_clp: number; duration_minutes: number }[]
  professionals: { id: number; name: string }[]
}

// Fictional demo portraits only. Professional names and the roster come from Flask.
const portraits: Record<number, string> = { 1: elenaImage, 2: mateoImage, 3: inesImage }

function ProfessionalAvatar({ id, name }: { id: number; name: string }) {
  const [failed, setFailed] = useState(false)
  const words = name.trim().split(/\s+/)
  const initials = [words[0], ...(words.length > 1 ? [words.at(-1)!] : [])]
    .map(word => Array.from(word)[0] ?? '').join('').toLocaleUpperCase('es')
  return (
    <span className="public-avatar" aria-hidden="true">
      {initials}
      {portraits[id] && !failed && <img src={portraits[id]} alt="" width="80" height="80"
        loading="lazy" onError={() => setFailed(true)} />}
    </span>
  )
}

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
      <header className="public-header">
        <a className="public-brand" href="#contenido" aria-label={profile?.name ?? 'Encuadrado Centros'}>
          <img className="public-logo" src={logo} alt="" width="48" height="48" />
          <span className="public-brand-name">{profile?.name ?? 'Encuadrado Centros'}</span>
        </a>
        <nav aria-label="Navegación del centro">
          {profile && <>
            <a href="#servicios" aria-label="Servicios">
              <img className="public-nav-icon" src={servicesIcon} alt="" width="24" height="24" />
              <span className="public-nav-label">Servicios</span>
            </a>
            <a href="#profesionales" aria-label="Profesionales">
              <img className="public-nav-icon" src={teamIcon} alt="" width="24" height="24" />
              <span className="public-nav-label">Profesionales</span>
            </a>
            <a className="public-button" href="#reservar" aria-label="Agendar una cita">
              <img className="public-nav-icon" src={bookingIcon} alt="" width="24" height="24" />
              <span className="public-nav-label">Agendar una cita</span>
            </a>
          </>}
          <a className="public-button public-button-secondary" href="/agenda" aria-label="Acceso Profesionales">
            <img className="public-nav-icon" src={accessIcon} alt="" width="24" height="24" />
            <span className="public-nav-label">Acceso Profesionales</span>
          </a>
        </nav>
      </header>
      <main id="contenido" tabIndex={-1}>
        {profile ? <>
          <PublicHero profile={profile} />
          <section id="servicios" className="public-services" aria-labelledby="services-title">
            <div className="public-container">
              <h2 id="services-title">Nuestros servicios</h2>
              <p>Contamos con distintos servicios enfocados en tu bienestar</p>
              <div className="public-card-grid">
                {profile.services.map(service => <article className="public-card" key={service.id}>
                  <h3 className="public-service-heading">
                    <span>{service.name}</span>
                    <span className="public-duration">{service.duration_minutes} min</span>
                  </h3>
                  <p className="public-price">{formatPrice(service.price_clp)}</p>
                  <a className="public-button" href="#reservar" aria-label={`Ir al formulario de reserva: ${service.name}`}>Agendar</a>
                </article>)}
              </div>
              {!profile.services.length && <p>No hay servicios disponibles para reservar.</p>}
            </div>
          </section>
          <section id="profesionales" className="public-container public-team" aria-labelledby="team-title">
            <h2 id="team-title">Nuestro equipo</h2>
            <p>Profesionales con trayectoria clínica comprometidos con una atención cercana y basada en evidencia.</p>
            <div className="public-card-grid">
              {profile.professionals.map(professional => <article className="public-card" key={professional.id}>
                <ProfessionalAvatar {...professional} />
                <h3>{professional.name}</h3>
                <p className="public-eyebrow">Medicina Integrativa</p>
                <a className="public-button" href="#reservar" aria-label={`Ir al formulario de reserva: ${professional.name}`}>Agendar</a>
              </article>)}
            </div>
            {!profile.professionals.length && <p>No hay profesionales disponibles.</p>}
          </section>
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
