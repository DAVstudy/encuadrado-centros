import type { PublicProfileData } from './types'
import { bookingPath } from '../../lib/public-center'

type Props = {
  services: PublicProfileData['services']
  formatPrice: (price: number) => string
}

export function ServicesSection({ services, formatPrice }: Props) {
  return (
    <section id="servicios" className="public-services" aria-labelledby="services-title">
      <div className="public-container">
        <h2 id="services-title">Nuestros servicios</h2>
        <p>Contamos con distintos servicios enfocados en tu bienestar</p>
        <div className="public-card-grid">
          {services.map(service => <article className="public-card" key={service.id}>
            <h3 className="public-service-heading">
              <span>{service.name}</span>
              <span className="public-duration">{service.duration_minutes} min</span>
            </h3>
            <p className="public-price">{formatPrice(service.price_clp)}</p>
            <a className="public-button" href={`${bookingPath}?service_id=${service.id}`} aria-label={`Ir al formulario de reserva: ${service.name}`}>Agendar</a>
          </article>)}
        </div>
        {!services.length && <p>No hay servicios disponibles para reservar.</p>}
      </div>
    </section>
  )
}
