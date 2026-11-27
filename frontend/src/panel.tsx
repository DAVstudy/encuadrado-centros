import { useEffect, useState, type FormEvent } from 'react'

const roleLabels = { admin: 'Administrador', member: 'Miembro', limited: 'Limitado' }
type Account = { name: string; role: keyof typeof roleLabels }
type Appointment = {
  id: number; starts_at: string; service_name: string; professional_name: string
  patient_name: string; patient_email: string; patient_phone: string
}

function post(path: string, data: object) {
  return fetch(path, {
    method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(data),
  })
}

export function Login() {
  const [pending, setPending] = useState(false)
  const [error, setError] = useState('')

  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault()
    const data = new FormData(event.currentTarget)
    setPending(true)
    setError('')
    try {
      const response = await post('/api/session', { email: data.get('email'), password: data.get('password') })
      if (response.ok) {
        window.location.replace('/agenda')
        return
      }
      if (response.status !== 401) throw new Error('Login unavailable')
      setError('Correo o contraseña incorrectos.')
    } catch {
      setError('No se pudo iniciar sesión. Vuelve a intentarlo.')
    }
    setPending(false)
  }

  return <main>
    <h1>Iniciar sesión</h1>
    <form method="post" onSubmit={submit}>
      <fieldset disabled={pending}>
        <legend>Acceso a la agenda del centro</legend>
        <p><label>Correo electrónico <input name="email" type="email" autoComplete="username" maxLength={254} required /></label></p>
        <p><label>Contraseña <input name="password" type="password" autoComplete="current-password" maxLength={256} required /></label></p>
        <button type="submit">{pending ? 'Ingresando…' : 'Iniciar sesión'}</button>
      </fieldset>
    </form>
    {error && <p role="alert">{error}</p>}
    <p><a href="/centros/centro-bienestar">Volver al perfil público</a></p>
  </main>
}

export function Agenda() {
  const [account, setAccount] = useState<Account | null>(null)
  const [appointments, setAppointments] = useState<Appointment[] | null>(null)
  const [loadFailed, setLoadFailed] = useState(false)
  const [leaving, setLeaving] = useState(false)
  const [logoutFailed, setLogoutFailed] = useState(false)

  useEffect(() => {
    const controller = new AbortController()

    async function load() {
      const options = { signal: controller.signal }
      const identity = await fetch('/api/session', options)
      if (identity.status === 401) return window.location.replace('/iniciar-sesion')
      if (!identity.ok) throw new Error('Session unavailable')
      setAccount(await identity.json())

      const result = await fetch('/api/agenda', options)
      if (result.status === 401) return window.location.replace('/iniciar-sesion')
      if (!result.ok) throw new Error('Agenda unavailable')
      setAppointments((await result.json()).appointments)
    }

    function revalidate(event: PageTransitionEvent) {
      if (event.persisted) window.location.reload()
    }

    window.addEventListener('pageshow', revalidate)
    void load().catch(() => { if (!controller.signal.aborted) setLoadFailed(true) })
    return () => {
      controller.abort()
      window.removeEventListener('pageshow', revalidate)
    }
  }, [])

  async function logout() {
    setLeaving(true)
    setLogoutFailed(false)
    try {
      const response = await post('/api/session/logout', {})
      if (!response.ok) throw new Error('Logout unavailable')
      window.location.replace('/iniciar-sesion')
    } catch {
      setLogoutFailed(true)
      setLeaving(false)
    }
  }

  return <main>
    <h1>Agenda interna</h1>
    {account && <>
      <p>{account.name} · Rol: {roleLabels[account.role]}{account.role === 'limited' && ' (solo lectura)'}</p>
      <button type="button" disabled={leaving} onClick={() => void logout()}>
        {leaving ? 'Cerrando sesión…' : 'Cerrar sesión'}
      </button>
      {logoutFailed && <p role="alert">No se pudo cerrar sesión. Vuelve a intentarlo.</p>}
    </>}
    {loadFailed ? <p role="alert">No se pudo cargar la agenda. Recarga la página para volver a intentarlo.</p>
      : appointments === null ? <p role="status">Cargando la agenda…</p>
      : appointments.length === 0 ? <p>No hay citas para mostrar.</p>
      : <table>
        <caption>{account?.role === 'admin' ? 'Citas del centro' : 'Mis citas'}</caption>
        <thead><tr>
          <th scope="col">Fecha y hora</th><th scope="col">Paciente</th><th scope="col">Contacto</th>
          <th scope="col">Servicio</th>{account?.role === 'admin' && <th scope="col">Profesional</th>}
        </tr></thead>
        <tbody>{appointments.map(appointment => {
          const [date, time] = appointment.starts_at.split('T')
          return <tr key={appointment.id}>
            <td><time dateTime={appointment.starts_at}>{date.split('-').reverse().join('/')} {time}</time></td>
            <td>{appointment.patient_name}</td>
            <td>{appointment.patient_email}<br />{appointment.patient_phone}</td>
            <td>{appointment.service_name}</td>
            {account?.role === 'admin' && <td>{appointment.professional_name}</td>}
          </tr>
        })}</tbody>
      </table>}
    <p><a href="/centros/centro-bienestar">Volver al perfil público</a></p>
  </main>
}
