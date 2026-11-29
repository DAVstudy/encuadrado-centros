import type { ReactNode } from 'react'
import logo from '../../assets/logo-demo.png'
import { publicCenterPath } from '../../lib/public-center'

export function StaffLayout({ children }: { children: ReactNode }) {
  return <div className="staff-panel">
    <header className="staff-header">
      <a href={publicCenterPath} aria-label="Volver al perfil público">
        <img src={logo} alt="" width="48" height="48" />
        <span>Centro Bienestar</span>
      </a>
      <span className="staff-header-label">Acceso Profesionales</span>
    </header>
    {children}
  </div>
}
