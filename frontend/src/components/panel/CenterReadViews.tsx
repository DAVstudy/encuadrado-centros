import type { CenterSettings, Service } from './types'

export function CenterSettingsReadView({ settings }: { settings: CenterSettings }) {
  return <section aria-labelledby="center-heading">
    <h2 id="center-heading">Perfil y horario del centro</h2>
    <p>Solo lectura. No puedes modificar la configuración del centro.</p>
    <dl>
      <dt>Nombre del centro</dt><dd>{settings.name}</dd>
      <dt>Descripción</dt><dd>{settings.description || 'Sin descripción.'}</dd>
      <dt>Apertura</dt><dd>{settings.opens_at}</dd>
      <dt>Cierre</dt><dd>{settings.closes_at}</dd>
      <dt>Términos y condiciones (versión {settings.terms_version})</dt>
      <dd style={{ whiteSpace: 'pre-wrap', overflowWrap: 'anywhere' }}>{settings.terms_text}</dd>
    </dl>
  </section>
}

export function CatalogReadView({ services }: { services: Service[] }) {
  return <section aria-labelledby="catalog-heading">
    <h2 id="catalog-heading">Catálogo de servicios</h2>
    <p>Solo lectura. No puedes modificar los servicios del centro.</p>
    {services.length === 0 ? <p>No hay servicios activos.</p> : <ul>
      {services.map(service => <li className="staff-service-row" key={service.id}>
        <span>{service.name} · {service.price_clp} CLP · {service.duration_minutes} min</span>
      </li>)}
    </ul>}
  </section>
}
