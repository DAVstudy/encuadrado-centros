import type { LoginFormProps } from './types'
import { publicCenterPath } from '../../lib/public-center'
import { StaffLayout } from './StaffLayout'

export function LoginForm({ pending, error, onSubmit }: LoginFormProps) {
  return <StaffLayout>
    <main className="staff-main staff-login">
      <section className="staff-card" aria-labelledby="login-heading">
        <p className="staff-eyebrow">Agenda interna</p>
        <h1 id="login-heading">Iniciar sesión</h1>
        <form method="post" onSubmit={onSubmit}>
          <fieldset disabled={pending}>
            <legend>Acceso a la agenda del centro</legend>
            <p><label>Correo electrónico <input name="email" type="email" autoComplete="username" maxLength={254} required /></label></p>
            <p><label>Contraseña <input name="password" type="password" autoComplete="current-password" maxLength={256} required /></label></p>
            <button className="staff-button" type="submit">{pending ? 'Ingresando…' : 'Iniciar sesión'}</button>
          </fieldset>
        </form>
        {error && <p role="alert" className="staff-alert">{error}</p>}
        <p className="staff-return"><a href={publicCenterPath}>Volver al perfil público</a></p>
      </section>
    </main>
  </StaffLayout>
}
