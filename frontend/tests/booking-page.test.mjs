import assert from 'node:assert/strict'
import test from 'node:test'
import { createElement } from 'react'
import { renderToStaticMarkup } from 'react-dom/server'
import { loadComponent } from './component-loader.mjs'

function render(props) {
  const { BookingPage } = loadComponent(new URL('../src/components/booking/BookingPage.tsx', import.meta.url))
  return renderToStaticMarkup(createElement(BookingPage, props))
}

const profile = {
  name: 'Centro de prueba', description: 'Perfil actual', opens_at: '10:00', closes_at: '17:00',
  first_date: '2040-02-01', last_date: '2040-02-29',
  services: [{ id: 1, name: 'Sesión Psicológica', price_clp: 25000, duration_minutes: 30 }],
  professionals: [{ id: 1, name: 'Elena Vidal' }],
}

test('booking screen renders the existing real-catalog form and both entry choices', () => {
  const html = render({ profile })
  assert.ok(html.includes('Agenda tu próxima cita'))
  assert.equal((html.match(/<form/g) ?? []).length, 1)
  assert.ok(html.includes('Por servicio'))
  assert.ok(html.includes('Por profesional'))
  assert.ok(html.includes('Sesión Psicológica'))
  assert.ok(html.includes('$25.000'))
  assert.ok(html.includes('30 min'))
})

test('booking navigation returns to actual profile sections rather than dead page anchors', () => {
  const html = render({ profile })
  for (const target of ['/centros/centro-bienestar', '/centros/centro-bienestar#servicios',
    '/centros/centro-bienestar#profesionales', '/agenda', '#reservar']) {
    assert.ok(html.includes(`href="${target}"`), `Missing destination: ${target}`)
  }
  assert.ok(html.includes('id="reservar"'))
})

test('booking loading and failure states do not mount a blank or invented reservation form', () => {
  const loading = render({ profile: null })
  assert.ok(loading.includes('role="status"'))
  const failed = render({ profile: null, failed: true })
  assert.ok(failed.includes('role="alert"'))
  for (const html of [loading, failed]) {
    assert.ok(!html.includes('<form'))
    assert.ok(!html.includes('Sesión Psicológica'))
    assert.ok(html.includes('href="/centros/centro-bienestar"'))
  }
})
