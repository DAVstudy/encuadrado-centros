import { useState } from 'react'
import type { PublicProfileData } from './types'
import elenaImage from '../../assets/elena-demo.jpg'
import mateoImage from '../../assets/mateo-demo.jpg'
import inesImage from '../../assets/ines-demo.jpg'
import { bookingPath } from '../../lib/public-center'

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

export function ProfessionalsSection({ professionals }: { professionals: PublicProfileData['professionals'] }) {
  return (
    <section id="profesionales" className="public-container public-team" aria-labelledby="team-title">
      <h2 id="team-title">Nuestro equipo</h2>
      <p>Profesionales con trayectoria clínica comprometidos con una atención cercana y basada en evidencia.</p>
      <div className="public-card-grid">
        {professionals.map(professional => <article className="public-card" key={professional.id}>
          <ProfessionalAvatar {...professional} />
          <h3>{professional.name}</h3>
          <p className="public-eyebrow">Medicina Integrativa</p>
          <a className="public-button" href={bookingPath} aria-label={`Ir al formulario de reserva: ${professional.name}`}>Agendar</a>
        </article>)}
      </div>
      {!professionals.length && <p>No hay profesionales disponibles.</p>}
    </section>
  )
}
