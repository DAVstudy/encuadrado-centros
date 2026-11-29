import type { PublicProfileData } from './types'
import clinicImage from '../../assets/clinic-demo.jpg'
import { bookingPath } from '../../lib/public-center'

export function PublicHero({ profile }: { profile: PublicProfileData }) {
  return (
    <section className="public-hero public-container" aria-labelledby="public-title">
      <div>
        <p className="public-eyebrow">Un espacio para tu bienestar</p>
        <h1 id="public-title">{profile.name}</h1>
        {profile.description && <p className="public-intro">{profile.description}</p>}
        <div className="public-actions">
          <a className="public-button" href={bookingPath}>Agendar una cita</a>
          <a className="public-button public-button-secondary" href="#profesionales">Conoce al equipo</a>
        </div>
        <p className="public-hours">Horario: <strong>{profile.opens_at}–{profile.closes_at}</strong></p>
      </div>
      <img className="public-clinic-image" src={clinicImage} alt="Espacio de atención del centro"
        width="1200" height="900" decoding="async" />
    </section>
  )
}
