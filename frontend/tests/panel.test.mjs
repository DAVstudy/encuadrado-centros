import assert from 'node:assert/strict'
import test from 'node:test'
import { createElement } from 'react'
import { renderToStaticMarkup } from 'react-dom/server'
import { loadComponent } from './component-loader.mjs'

const { LoginForm } = loadComponent(new URL('../src/components/panel/LoginForm.tsx', import.meta.url))
const { AgendaView } = loadComponent(new URL('../src/components/panel/AgendaView.tsx', import.meta.url))
const { AppointmentTable } = loadComponent(new URL('../src/components/panel/AppointmentTable.tsx', import.meta.url))
const { SessionIdentity } = loadComponent(new URL('../src/components/panel/SessionIdentity.tsx', import.meta.url))
const { PanelNavigation } = loadComponent(new URL('../src/components/panel/PanelNavigation.tsx', import.meta.url))
const { CenterSettingsReadView, CatalogReadView } = loadComponent(new URL('../src/components/panel/CenterReadViews.tsx', import.meta.url))

function render(Component, props) {
  return renderToStaticMarkup(createElement(Component, props))
}

const appointment = {
  id: 7, starts_at: '2040-02-03T10:30', service_name: 'Consulta', professional_name: 'Elena Vidal',
  patient_name: 'Ana Demo', patient_email: 'ana@example.test', patient_phone: '+56 9 1234 5678', cancelled_at: null,
}

test('limited accounts see active and cancelled status without an action or status column', () => {
  const html = render(AppointmentTable, {
    account: { name: 'Inés Silva', role: 'limited' }, canCancel: false, cancelling: null, onCancel() {},
    appointments: [appointment, { ...appointment, id: 99, cancelled_at: '2040-02-01T10:00' }],
  })
  assert.match(html, /class="staff-appointment-status">Vigente<\/span>/)
  assert.match(html, /class="staff-appointment-status">Cancelada<\/span>/)
  assert.doesNotMatch(html, /<th[^>]*>Estado<\/th>|Acciones|<button/)
})

test('login keeps native required credentials and shows pending and errors', () => {
  const html = render(LoginForm, { pending: false, error: '' })
  assert.match(html, /<input[^>]*type="email"[^>]*autoComplete="username"[^>]*maxLength="254"[^>]*required=""[^>]*name="email"/)
  assert.match(html, /<input[^>]*type="password"[^>]*autoComplete="current-password"[^>]*maxLength="256"[^>]*required=""[^>]*name="password"/)
  const pending = render(LoginForm, { pending: true, error: 'No se pudo iniciar sesión.' })
  assert.match(pending, /<fieldset disabled="">/)
  assert.match(pending, /Ingresando…/)
  assert.match(pending, /role="alert"/)
  assert.match(pending, /href="\/centros\/centro-bienestar"/)
})

test('agenda roles separate center-wide reading from editing and cancellation', () => {
  const base = { appointments: [appointment], loadFailed: false, cancelling: null, cancelError: '', onLogout() {}, onCancel() {} }
  const admin = render(AgendaView, { ...base, canCancel: true, account: { name: 'Admin', role: 'admin' },
    centerEditor: createElement('div', null, 'Configuración del centro'), catalogEditor: createElement('div', null, 'Catálogo de servicios') })
  assert.match(admin, /<th scope="col">Profesional<\/th>/)
  assert.match(admin, /Citas del centro/)
  assert.match(admin, /Cancelar/)
  assert.match(admin, /Configuración del centro/)
  assert.match(admin, /Catálogo de servicios/)
  assert.match(admin, /Configuración/)
  assert.match(admin, /Servicios/)
  assert.match(admin, /Citas/)
  assert.match(admin, /class="staff-view-panel" hidden=""/)
  assert.match(admin, /aria-current="page"/)
  assert.match(admin, /name="Admin"|>Admin</)

  const member = render(AgendaView, { ...base, canCancel: true, account: { name: 'Miembro', role: 'member' } })
  assert.doesNotMatch(member, /<th scope="col">Profesional<\/th>/)
  assert.match(member, /Mis citas/)
  assert.match(member, /Cancelar/)
  assert.doesNotMatch(member, /Editar perfil|Gestionar catálogo/)
  assert.doesNotMatch(member, /Configuración|Servicios/)

  const limited = render(AgendaView, { ...base, canCancel: false, account: { name: 'Limitado', role: 'limited' },
    centerEditor: createElement('div', null, 'Datos del centro'), catalogEditor: createElement('div', null, 'Catálogo disponible') })
  assert.match(limited, /solo lectura/)
  assert.match(limited, /<th scope="col">Profesional<\/th>/)
  assert.match(limited, /Citas del centro/)
  assert.match(limited, /Datos del centro/)
  assert.match(limited, /Catálogo disponible/)
  assert.match(limited, /Configuración/)
  assert.match(limited, /Servicios/)
  assert.doesNotMatch(limited, /Acciones|Cancelar/)
  assert.doesNotMatch(limited, /\b\d{1,2}\.\d{3}\.\d{3}-[\dkK]\b/)
})

test('limited center sections show settings and services as text without mutation controls', () => {
  const settings = { name: 'Centro Demo', description: '<Descripción>', opens_at: '09:00', closes_at: '18:00',
    terms_text: 'Primera línea\n<script>terms()</script>', terms_version: 3 }
  const services = [{ id: 1, name: '<Consulta>', price_clp: 25000, duration_minutes: 30 }]
  const html = render(AgendaView, {
    account: { name: 'Lector', role: 'limited' }, appointments: [appointment], canCancel: false,
    onLogout() {}, onCancel() {},
    centerEditor: createElement(CenterSettingsReadView, { settings }),
    catalogEditor: createElement(CatalogReadView, { services }),
  })
  assert.match(html, /Centro Demo/)
  assert.match(html, /&lt;Descripción&gt;/)
  assert.match(html, /09:00/)
  assert.match(html, /18:00/)
  assert.match(html, /Primera línea\n&lt;script&gt;terms\(\)&lt;\/script&gt;/)
  assert.match(html, /Términos y condiciones/)
  assert.match(html, /&lt;Consulta&gt; · 25000 CLP · 30 min/)
  assert.doesNotMatch(html, /<form|<input|<textarea|<select|Guardar|Crear servicio|Retirar|>Editar<|Cancelar/)
  assert.match(render(CatalogReadView, { services: [] }), /No hay servicios activos/)
  assert.match(render(CenterSettingsReadView, { settings: { ...settings, description: '' } }), /Sin descripción/)
})

test('agenda handles loading, failure, empty, and cancelled rows accessibly', () => {
  const base = { account: { name: 'Miembro', role: 'member' }, cancelling: null, cancelError: '', onLogout() {}, onCancel() {} }
  assert.match(render(AgendaView, { ...base, appointments: null, loadFailed: false }), /role="status"/)
  assert.match(render(AgendaView, { ...base, appointments: null, loadFailed: true }), /role="alert"/)
  assert.match(render(AgendaView, { ...base, appointments: [], loadFailed: false }), /No hay citas para mostrar/)
  const cancelled = render(AgendaView, { ...base, appointments: [{ ...appointment, cancelled_at: '2040-01-01T10:00' }], loadFailed: false })
  assert.match(cancelled, /Cancelada/)
  assert.doesNotMatch(cancelled, /<button[^>]*>Cancelar<\/button>/)
  assert.match(cancelled, /role="region"[^>]*tabindex="0"/)
  assert.match(cancelled, /<caption>Mis citas<\/caption>/)
})

test('appointment table omits private contact and status columns and separates date from time', () => {
  const html = render(AppointmentTable, { account: { name: 'Admin', role: 'admin' }, appointments: [appointment],
    cancelling: null, canCancel: true, onCancel() {} })
  assert.doesNotMatch(html, /Contacto|Estado|ana@example\.test|\+56 9 1234 5678/)
  assert.match(html, /03\/02\/2040<\/time><br\/><time[^>]*>10:30/)
  assert.match(html, /aria-label="Cancelar la cita de Ana Demo del 2040-02-03 10:30"[^>]*><span[^>]*>×/)
})

test('navigation exposes the three center views to admin and limited, but not member', () => {
  for (const role of ['admin', 'member', 'limited']) {
    const html = render(PanelNavigation, { canViewCenter: role !== 'member', activeView: 'appointments', onSelect() {} })
    assert.match(html, /Citas/)
    assert.equal(html.includes('Servicios'), role !== 'member')
    assert.equal(html.includes('Configuración'), role !== 'member')
    assert.equal((html.match(/aria-current="page"/g) ?? []).length, 1)
  }
})

test('session identity uses authenticated professional ID for portrait and falls back to initials', () => {
  const known = render(SessionIdentity, { account: { name: 'Elena Vidal', role: 'member', professional_id: 1 } })
  assert.match(known, /staff-identity/)
  assert.match(known, /Elena Vidal/)
  assert.match(known, /Miembro/)
  assert.match(known, /elena-demo\.jpg/)
  const unknown = render(SessionIdentity, { account: { name: 'Elena Vidal', role: 'admin', professional_id: 999 } })
  assert.match(unknown, />EV</)
  assert.doesNotMatch(unknown, /<img/)
  const oldAccount = render(SessionIdentity, { account: { name: 'Elena Vidal', role: 'admin' } })
  assert.match(oldAccount, />EV</)
})

test('session identity and navigation share a sidebar separate from panel content', () => {
  const html = render(AgendaView, {
    account: { name: 'Elena Vidal', role: 'admin', professional_id: 1 }, appointments: [],
    canCancel: true, cancelling: null, onLogout() {}, onCancel() {},
  })
  const sidebar = html.match(/<aside class="staff-sidebar"[^>]*>[\s\S]*?<\/aside>/)?.[0] ?? ''
  assert.match(sidebar, /staff-identity/)
  assert.match(sidebar, /Navegación del panel/)
  assert.doesNotMatch(sidebar, /staff-appointments/)
  assert.match(html, /class="staff-view-content"/)
})

test('one cancellation disables every row action while a request is pending', () => {
  const pending = { ...appointment, id: 8, patient_name: 'Otra persona' }
  const html = render(AgendaView, {
    account: { name: 'Miembro', role: 'member' }, appointments: [appointment, pending], loadFailed: false,
    cancelling: 7, cancelError: '', canCancel: true, onLogout() {}, onCancel() {},
  })
  assert.equal((html.match(/disabled="" aria-label="Cancelar la cita/g) ?? []).length, 2)
  assert.match(html, /Cancelando…/)
})

const boundaryRow = {
  id: 7, starts_at: '2040-02-03T10:30', service_name: 'Consulta', professional_name: 'Profesional',
  patient_name: '<Paciente>', patient_email: 'fake@example.test', patient_phone: '555', cancelled_at: null,
}

for (const role of ['admin', 'member', 'limited']) {
  test(`${role}: cancelled rows never regain cancellation controls`, () => {
    const html = renderToStaticMarkup(createElement(AppointmentTable, {
      account: { name: 'Cuenta', role },
      appointments: [boundaryRow, { ...boundaryRow, id: 8 }, { ...boundaryRow, id: 9, cancelled_at: '2040-02-01' }],
      canCancel: role !== 'limited', cancelling: 7, onCancel() {},
    }))
    const permitted = role !== 'limited'
    assert.equal((html.match(/aria-label="Cancelar la cita/g) ?? []).length, permitted ? 2 : 0)
    assert.equal((html.match(/disabled="" aria-label="Cancelar la cita/g) ?? []).length, permitted ? 2 : 0)
    assert.equal(html.includes('<th scope="col">Profesional</th>'), role !== 'member')
    assert.match(html, /role="region"[^>]*tabindex="0"/)
    assert.match(html, /Cancelada/)
    assert.equal((html.match(/class="staff-appointment-status">Vigente<\/span>/g) ?? []).length, 2)
    assert.equal((html.match(/class="staff-appointment-status">Cancelada<\/span>/g) ?? []).length, 1)
    assert.doesNotMatch(html, /<th[^>]*>Estado<\/th>/)
    assert.doesNotMatch(html, /<Paciente>/)
    assert.equal((html.match(/&lt;Paciente&gt;<\/td>/g) ?? []).length, 3)
  })
}
