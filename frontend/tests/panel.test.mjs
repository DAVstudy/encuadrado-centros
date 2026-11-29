import assert from 'node:assert/strict'
import test from 'node:test'
import { createElement } from 'react'
import { renderToStaticMarkup } from 'react-dom/server'
import { loadComponent } from './component-loader.mjs'

const { LoginForm } = loadComponent(new URL('../src/components/panel/LoginForm.tsx', import.meta.url))
const { AgendaView } = loadComponent(new URL('../src/components/panel/AgendaView.tsx', import.meta.url))
const { AppointmentTable } = loadComponent(new URL('../src/components/panel/AppointmentTable.tsx', import.meta.url))

function render(Component, props) {
  return renderToStaticMarkup(createElement(Component, props))
}

const appointment = {
  id: 7, starts_at: '2040-02-03T10:30', service_name: 'Consulta', professional_name: 'Elena Vidal',
  patient_name: 'Ana Demo', patient_email: 'ana@example.test', patient_phone: '+56 9 1234 5678', cancelled_at: null,
}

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

test('agenda roles expose only their established columns, actions, and admin editors', () => {
  const base = { appointments: [appointment], loadFailed: false, cancelling: null, cancelError: '', onLogout() {}, onCancel() {} }
  const admin = render(AgendaView, { ...base, canCancel: true, account: { name: 'Admin', role: 'admin' }, editors: createElement('div', null, 'Centro y catálogo') })
  assert.match(admin, /<th scope="col">Profesional<\/th>/)
  assert.match(admin, /Citas del centro/)
  assert.match(admin, /Cancelar/)
  assert.match(admin, /Centro y catálogo/)

  const member = render(AgendaView, { ...base, canCancel: true, account: { name: 'Miembro', role: 'member' } })
  assert.doesNotMatch(member, /<th scope="col">Profesional<\/th>/)
  assert.match(member, /Mis citas/)
  assert.match(member, /Cancelar/)
  assert.doesNotMatch(member, /Editar perfil|Gestionar catálogo/)

  const limited = render(AgendaView, { ...base, canCancel: false, account: { name: 'Limitado', role: 'limited' }, editors: createElement('div', null, 'Centro y catálogo') })
  assert.match(limited, /solo lectura/)
  assert.doesNotMatch(limited, /<th scope="col">Profesional<\/th>|Acciones|Cancelar|Centro y catálogo/)
  assert.doesNotMatch(limited, /\b\d{1,2}\.\d{3}\.\d{3}-[\dkK]\b/)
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
    assert.equal(html.includes('<th scope="col">Profesional</th>'), role === 'admin')
    assert.match(html, /role="region"[^>]*tabindex="0"/)
    assert.match(html, /Cancelada/)
    assert.doesNotMatch(html, /<Paciente>/)
    assert.equal((html.match(/&lt;Paciente&gt;<\/td>/g) ?? []).length, 3)
  })
}
