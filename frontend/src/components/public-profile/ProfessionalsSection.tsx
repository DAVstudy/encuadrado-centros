import type { PublicProfileData } from './types'
import { bookingPath } from '../../lib/public-center'
import { ProfessionalAvatar } from '../shared/ProfessionalAvatar'

export function ProfessionalsSection({ professionals }: { professionals: PublicProfileData['professionals'] }) {
  return (
    <section id="profesionales" className="public-container public-team" aria-labelledby="team-title">
      <h2 id="team-title">Nuestro equipo</h2>
      <p>Profesionales con trayectoria clínica comprometidos con una atención cercana y basada en evidencia.</p>
      <div className="public-card-grid">
        {professionals.map(professional => <article className="public-card" key={professional.id}>
          <ProfessionalAvatar {...professional} className="public-avatar" />
          <h3>{professional.name}</h3>
          <p className="public-eyebrow">Medicina Integrativa</p>
          <a className="public-button" href={`${bookingPath}?professional_id=${professional.id}`} aria-label={`Ir al formulario de reserva: ${professional.name}`}>Agendar</a>
        </article>)}
      </div>
      {!professionals.length && <p>No hay profesionales disponibles.</p>}
    </section>
  )
}
