import logo from '../../assets/logo-demo.png'
import servicesIcon from '../../assets/icons/cuidado-de-la-salud.png'
import teamIcon from '../../assets/icons/equipo-medico.png'
import bookingIcon from '../../assets/icons/agenda.png'
import accessIcon from '../../assets/icons/administracion.png'
import { bookingPath } from '../../lib/public-center'

type Props = {
  name: string
  showSections: boolean
  profileHref?: string
  bookingHref?: string
}

export function PublicHeader({ name, showSections, profileHref = '', bookingHref = bookingPath }: Props) {
  return (
    <header className="public-header">
      <a className="public-brand" href={`${profileHref}#contenido`} aria-label={name}>
        <img className="public-logo" src={logo} alt="" width="48" height="48" />
        <span className="public-brand-name">{name}</span>
      </a>
      <nav aria-label="Navegación del centro">
        {showSections && <>
          <a href={`${profileHref}#servicios`} aria-label="Servicios">
            <img className="public-nav-icon" src={servicesIcon} alt="" width="24" height="24" />
            <span className="public-nav-label">Servicios</span>
          </a>
          <a href={`${profileHref}#profesionales`} aria-label="Profesionales">
            <img className="public-nav-icon" src={teamIcon} alt="" width="24" height="24" />
            <span className="public-nav-label">Profesionales</span>
          </a>
          <a className="public-button" href={bookingHref} aria-label="Agendar una cita">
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
  )
}
