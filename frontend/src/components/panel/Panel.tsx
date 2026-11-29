import { useEffect, useState, type FormEvent } from 'react'
import { AgendaView } from './AgendaView'
import { LoginForm } from './LoginForm'
import { CatalogReadView, CenterSettingsReadView } from './CenterReadViews'
import type { Account, Appointment, CenterSettings, Service } from './types'
import { RescheduleForm, type RescheduledAppointment } from './RescheduleForm'

const centerApi = '/api/center-settings'
const settingsErrors: Record<string, string> = {
  invalid_name: 'Ingresa el nombre del centro.',
  invalid_description: 'La descripción admite hasta 400 caracteres.',
  invalid_schedule: 'La hora de apertura debe ser anterior a la de cierre.',
  invalid_terms: 'Ingresa los términos y condiciones (hasta 10000 caracteres).',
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

  return <LoginForm pending={pending} error={error} onSubmit={submit} />
}

export function CenterEditor({ readOnly = false }: { readOnly?: boolean }) {
  const [settings, setSettings] = useState<CenterSettings | null>(null)
  const [saving, setSaving] = useState(false)
  const [saved, setSaved] = useState(false)
  const [error, setError] = useState('')

  useEffect(() => {
    const controller = new AbortController()
    void fetch(centerApi, { signal: controller.signal }).then(async response => {
      if (response.status === 401) return window.location.replace('/iniciar-sesion')
      if (!response.ok) throw new Error('Center settings unavailable')
      setSettings(await response.json())
    }).catch(() => {
      if (!controller.signal.aborted) setError('No se pudo cargar el perfil. Recarga la página para volver a intentarlo.')
    })
    return () => controller.abort()
  }, [])

  function update(field: Exclude<keyof CenterSettings, 'terms_version'>, value: string) {
    setSettings(previous => previous && { ...previous, [field]: value })
    setSaved(false)
    setError('')
  }

  async function save(event: FormEvent<HTMLFormElement>) {
    event.preventDefault()
    if (readOnly || !settings || saving) return
    setSaving(true)
    setSaved(false)
    setError('')
    try {
      const response = await fetch(centerApi, {
        method: 'PUT', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(settings),
      })
      if (response.status === 401) return window.location.replace('/iniciar-sesion')
      if (response.status === 400) {
        const { error: code } = await response.json()
        setError(settingsErrors[code] ?? 'Revisa los datos del centro y vuelve a intentarlo.')
      } else if (!response.ok) {
        throw new Error('Center settings not saved')
      } else {
        setSettings(await response.json())
        setSaved(true)
      }
    } catch {
      setError('No se pudo confirmar el guardado. Vuelve a intentarlo.')
    } finally {
      setSaving(false)
    }
  }

  if (readOnly && settings) return <CenterSettingsReadView settings={settings} />

  return <section aria-labelledby="center-heading">
    <h2 id="center-heading">{readOnly ? 'Perfil y horario del centro' : 'Editar perfil y horario del centro'}</h2>
    {settings ? <form onSubmit={save}>
      <fieldset disabled={saving}>
        <legend>Perfil público y horario diario</legend>
        <p><label>Nombre del centro <input required value={settings.name}
          onChange={event => update('name', event.target.value)} /></label></p>
        <p><label>Descripción (hasta 400 caracteres) <textarea value={settings.description}
          onChange={event => update('description', event.target.value)} /></label></p>
        <p><label>Apertura <input type="time" required value={settings.opens_at}
          onChange={event => update('opens_at', event.target.value)} /></label></p>
        <p><label>Cierre <input type="time" required value={settings.closes_at}
          onChange={event => update('closes_at', event.target.value)} /></label></p>
        <p><label>Términos y condiciones del centro (hasta 10000 caracteres)
          <textarea required maxLength={10000} rows={14} value={settings.terms_text}
            onChange={event => update('terms_text', event.target.value)} /></label></p>
        <p>Versión vigente: {settings.terms_version}. Guardar un texto distinto requiere una nueva aceptación en las próximas reservas; las citas anteriores conservan sus condiciones.</p>
        <button type="submit">{saving ? 'Guardando…' : 'Guardar cambios'}</button>
      </fieldset>
    </form> : !error && <p role="status">Cargando el perfil del centro…</p>}
    {error && <p role="alert">{error}</p>}
    {saved && <p role="status">Cambios guardados. El horario y los términos vigentes se aplican a las nuevas reservas.</p>}
  </section>
}

const catalogApi = '/api/services'
const catalogErrors: Record<string, string> = {
  invalid_name: 'Ingresa el nombre del servicio.',
  invalid_price: 'Ingresa un precio entero no negativo en CLP.',
  invalid_duration: 'Ingresa una duración entera mayor que cero.',
  service_not_found: 'El servicio ya no está activo. Recarga la página para actualizar el catálogo.',
}

function CatalogEditor({ readOnly = false }: { readOnly?: boolean }) {
  const [services, setServices] = useState<Service[] | null>(null)
  const [editing, setEditing] = useState<Service | null>(null)
  const [saving, setSaving] = useState(false)
  const [error, setError] = useState('')
  const [notice, setNotice] = useState('')
  const [formOpen, setFormOpen] = useState(false)

  useEffect(() => {
    const controller = new AbortController()
    void fetch(catalogApi, { signal: controller.signal }).then(async response => {
      if (response.status === 401) return window.location.replace('/iniciar-sesion')
      if (!response.ok) throw new Error('Catalog unavailable')
      setServices((await response.json()).services)
    }).catch(() => {
      if (!controller.signal.aborted) setError('No se pudo cargar el catálogo. Recarga la página para volver a intentarlo.')
    })
    return () => controller.abort()
  }, [])

  function selectService(service: Service | null) {
    setEditing(service)
    setFormOpen(true)
    setError('')
    setNotice('')
  }

  async function changeCatalog(method: 'POST' | 'PUT' | 'DELETE', id: number | undefined, data: object) {
    if (readOnly || saving) return
    setSaving(true)
    setError('')
    setNotice('')
    try {
      const response = await fetch(id === undefined ? catalogApi : `${catalogApi}/${id}`, {
        method, headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(data),
      })
      if (response.status === 401) return window.location.replace('/iniciar-sesion')
      if (response.status === 400 || response.status === 404) {
        const { error: code } = await response.json()
        setError(catalogErrors[code] ?? 'Revisa los datos del servicio y vuelve a intentarlo.')
        return
      }
      if (!response.ok) throw new Error('Catalog update failed')
      if (method === 'DELETE') {
        setServices(previous => previous?.filter(service => service.id !== id) ?? null)
        if (editing?.id === id) setEditing(null)
        setNotice('Servicio retirado. Las citas confirmadas no cambiaron.')
      } else {
        const saved: Service = await response.json()
        setServices(previous => !previous ? null : method === 'POST' ? [...previous, saved] :
          previous.map(service => service.id === saved.id ? saved : service))
        setEditing(saved)
        setNotice(method === 'POST' ? 'Servicio creado.' : 'Cambios guardados.')
      }
    } catch {
      setError('No se pudo confirmar el cambio. Recarga la página para comprobar el catálogo.')
    } finally {
      setSaving(false)
    }
  }

  function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault()
    const form = new FormData(event.currentTarget)
    void changeCatalog(editing ? 'PUT' : 'POST', editing?.id, {
      name: form.get('name'), price_clp: Number(form.get('price')), duration_minutes: Number(form.get('minutes')),
    })
  }

  if (readOnly && services) return <CatalogReadView services={services} />

  return <section aria-labelledby="catalog-heading">
    <h2 id="catalog-heading">{readOnly ? 'Catálogo de servicios' : 'Gestionar catálogo de servicios'}</h2>
    {services ? <>
      {services.length === 0 ? <p>No hay servicios activos.</p> : <ul>
        {services.map(service => <li className="staff-service-row" key={service.id}>
          <span>{service.name} · {service.price_clp} CLP · {service.duration_minutes} min</span>
          <span className="staff-service-actions">
            <button className="staff-edit-service" type="button" disabled={saving} onClick={() => selectService(service)}
              aria-label={`Editar ${service.name}`}>Editar</button>
            <button className="staff-retire-service" type="button" disabled={saving} aria-label={`Retirar ${service.name}`} onClick={() => {
              if (window.confirm(`¿Retirar «${service.name}» de las nuevas reservas?`)) {
                void changeCatalog('DELETE', service.id, {})
              }
            }}>Retirar</button>
          </span>
        </li>)}
      </ul>}
      <button type="button" className="staff-create-service" disabled={saving} onClick={() => selectService(null)}>Crear servicio</button>
      <div className="staff-service-form" hidden={!formOpen}>
      <form key={editing?.id ?? 'new'} onSubmit={submit}>
        <fieldset disabled={saving}>
          <legend>{editing ? `Editar ${editing.name}` : 'Crear servicio'}</legend>
          <p><label>Nombre <input name="name" defaultValue={editing?.name} required /></label></p>
          <p><label>Precio (CLP) <input name="price" type="number" min="0" step="1"
            max={Number.MAX_SAFE_INTEGER} defaultValue={editing?.price_clp} required /></label></p>
          <p><label>Duración (minutos) <input name="minutes" type="number" min="1" step="1"
            max={Number.MAX_SAFE_INTEGER} defaultValue={editing?.duration_minutes} required /></label></p>
          <button type="submit">{editing ? 'Guardar cambios del servicio' : 'Crear servicio'}</button>{' '}
          {editing && <button type="button" onClick={() => selectService(null)}>Nuevo servicio</button>}
        </fieldset>
      </form>
      </div>
    </> : !error && <p role="status">Cargando el catálogo…</p>}
    {error && <p role="alert">{error}</p>}
    {notice && <p role="status">{notice}</p>}
  </section>
}

export function Agenda() {
  const [account, setAccount] = useState<Account | null>(null)
  const [appointments, setAppointments] = useState<Appointment[] | null>(null)
  const [loadFailed, setLoadFailed] = useState(false)
  const [leaving, setLeaving] = useState(false)
  const [logoutFailed, setLogoutFailed] = useState(false)
  const [cancelling, setCancelling] = useState<number | null>(null)
  const [cancelError, setCancelError] = useState('')
  const [rescheduling, setRescheduling] = useState<Appointment | null>(null)
  const [rescheduleMessage, setRescheduleMessage] = useState('')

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

  async function cancelAppointment(id: number) {
    if (cancelling !== null || rescheduling !== null) return
    setCancelling(id)
    setCancelError('')
    try {
      const response = await post(`/api/appointments/${id}/cancel`, {})
      if (response.status === 401) return window.location.replace('/iniciar-sesion')
      if (!response.ok) throw new Error('Cancellation unavailable')
      const { cancelled_at } = await response.json()
      setAppointments(previous => previous?.map(appointment =>
        appointment.id === id ? { ...appointment, cancelled_at } : appointment) ?? null)
    } catch {
      setCancelError('No se pudo cancelar la cita. Recarga la página para comprobar la agenda.')
    } finally {
      setCancelling(null)
    }
  }

  function requestCancellation(id: number) {
    if (rescheduling !== null || cancelling !== null) return
    if (window.confirm('¿Cancelar esta cita? La hora volverá a estar disponible.')) {
      void cancelAppointment(id)
    }
  }

  function requestRescheduling(id: number) {
    if (cancelling !== null || rescheduling !== null) return
    const appointment = appointments?.find(item => item.id === id && !item.cancelled_at)
    if (!appointment || account?.role === 'limited') return
    setCancelError('')
    setRescheduleMessage('')
    setRescheduling(appointment)
  }

  function rescheduled(value: RescheduledAppointment) {
    setAppointments(previous => previous?.map(appointment => appointment.id === value.id
      ? { ...appointment, starts_at: value.starts_at } : appointment)
      .sort((a, b) => a.starts_at.localeCompare(b.starts_at) || a.id - b.id) ?? null)
    setRescheduling(null)
    setRescheduleMessage('Cita reagendada. Se conservaron el servicio, el valor y las condiciones aceptadas.')
  }

  const canCancel = account !== null && account.role !== 'limited'
  const canViewCenter = account?.role === 'admin' || account?.role === 'limited'
  const readOnly = account?.role !== 'admin'

  return <AgendaView account={account} appointments={appointments} loadFailed={loadFailed} leaving={leaving}
    logoutFailed={logoutFailed} cancelling={cancelling} cancelError={cancelError} canCancel={canCancel}
    onLogout={() => void logout()} onCancel={requestCancellation}
    onReschedule={canCancel ? requestRescheduling : undefined} actionsDisabled={rescheduling !== null}
    rescheduleMessage={rescheduleMessage}
    rescheduleEditor={rescheduling && <RescheduleForm key={rescheduling.id} appointment={rescheduling}
      onClose={() => setRescheduling(null)} onSaved={rescheduled} />}
    centerEditor={canViewCenter && <CenterEditor readOnly={readOnly} />}
    catalogEditor={canViewCenter && <CatalogEditor readOnly={readOnly} />} />
}
