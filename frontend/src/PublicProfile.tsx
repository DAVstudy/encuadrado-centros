import { useState, type ReactNode } from 'react'
import clinicImage from './assets/clinic-demo.jpg'
import elenaImage from './assets/elena-demo.jpg'
import mateoImage from './assets/mateo-demo.jpg'
import inesImage from './assets/ines-demo.jpg'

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
        <a className="public-brand" href="#contenido">{profile?.name ?? 'Encuadrado Centros'}</a>
        <nav aria-label="Navegación del centro">
          {profile && <>
            <a href="#servicios">Servicios</a>
            <a href="#profesionales">Profesionales</a>
            <a className="public-button" href="#reservar">Agendar una cita</a>
          </>}
          <a href="/agenda">Agenda interna</a>
        </nav>
      </header>
      <main id="contenido" tabIndex={-1}>
        {profile ? <>
          <section className="public-hero public-container" aria-labelledby="public-title">
            <div>
              <p className="public-eyebrow">Un espacio para tu bienestar</p>
              <h1 id="public-title">{profile.name}</h1>
              {profile.description && <p className="public-intro">{profile.description}</p>}
              <div className="public-actions">
                <a className="public-button" href="#reservar">Agendar una cita</a>
                <a className="public-button public-button-secondary" href="#profesionales">Conoce al equipo</a>
              </div>
              <p className="public-hours">Horario diario: <strong>{profile.opens_at}–{profile.closes_at}</strong></p>
            </div>
            <figure>
              <img className="public-clinic-image" src={clinicImage} alt="Espacio de atención ilustrativo"
                width="1200" height="900" decoding="async" />
              <figcaption>Imagen ficticia generada con IA para esta demo.</figcaption>
            </figure>
          </section>
          <section id="servicios" className="public-services" aria-labelledby="services-title">
            <div className="public-container">
              <p className="public-eyebrow">Encuentra tu próxima atención</p>
              <h2 id="services-title">Nuestros servicios</h2>
              <p>Revisa los precios y la duración antes de elegir tu cita.</p>
              <div className="public-card-grid">
                {profile.services.map(service => <article className="public-card" key={service.id}>
                  <p className="public-duration">{service.duration_minutes} min</p>
                  <h3>{service.name}</h3>
                  <p className="public-price">{formatPrice(service.price_clp)}</p>
                  <a href="#reservar" aria-label={`Ir al formulario de reserva: ${service.name}`}>Ir a reservar <span aria-hidden="true">↗</span></a>
                </article>)}
              </div>
              {!profile.services.length && <p>No hay servicios disponibles para reservar.</p>}
            </div>
          </section>
          <section id="profesionales" className="public-container public-team" aria-labelledby="team-title">
            <p className="public-eyebrow">Conoce a quienes te acompañan</p>
            <h2 id="team-title">Nuestro equipo</h2>
            <p>Imágenes de profesionales ficticias, generadas con IA para esta demo.</p>
            <div className="public-card-grid">
              {profile.professionals.map(professional => <article className="public-card" key={professional.id}>
                <ProfessionalAvatar {...professional} />
                <h3>{professional.name}</h3>
                <a href="#reservar" aria-label={`Ir al formulario de reserva: ${professional.name}`}>Ir a reservar <span aria-hidden="true">↗</span></a>
              </article>)}
            </div>
            {!profile.professionals.length && <p>No hay profesionales disponibles.</p>}
          </section>
          <section id="reservar" className="public-booking public-container" aria-labelledby="booking-title">
            <div className="public-booking-heading">
              <p className="public-eyebrow">El siguiente paso, a tu ritmo</p>
              <h2 id="booking-title">Reserva tu próxima cita</h2>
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
        <a href="/agenda">Acceso del equipo</a>
      </footer>
    </div>
  )
}
