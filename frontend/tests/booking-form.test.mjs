import assert from 'node:assert/strict'
import test from 'node:test'
import { createElement } from 'react'
import { renderToStaticMarkup } from 'react-dom/server'
import { loadComponent } from './component-loader.mjs'

const booking = new URL('../src/components/booking/', import.meta.url)
const profile = {
  name: 'Centro de prueba', description: '', opens_at: '09:00', closes_at: '18:00',
  first_date: '2040-02-01', last_date: '2040-02-29',
  services: [{ id: 1, name: 'Sesión Psicológica', price_clp: 25000, duration_minutes: 30 }],
  professionals: [{ id: 2, name: 'Mateo Reyes' }],
  terms_text: 'Condiciones completas\n<script>unsafe()</script>', terms_version: 1,
}
const noop = () => {}

test('terms show the full escaped text and an initially unchecked required checkbox', () => {
  const html = render('BookingTerms', { text: profile.terms_text, accepted: false, onChange: noop })
  assert.ok(html.includes('Condiciones completas\n&lt;script&gt;unsafe()&lt;/script&gt;'))
  assert.match(html, /type="checkbox"[^>]*required=""/)
  assert.doesNotMatch(html, /checked=""|<script>/)
})
function render(name, props) {
  const component = loadComponent(new URL(`${name}.tsx`, booking))[name]
  return renderToStaticMarkup(createElement(component, props))
}

test('form has three numbered sections and a summary without allowing an incomplete confirmation', () => {
  const html = render('BookingForm', { profile })
  for (const label of ['1. Servicio o profesional', '2. Fecha y hora', '3. Tus datos', 'Resumen de tu cita']) {
    assert.ok(html.includes(label), `Missing section: ${label}`)
  }
  assert.ok(!html.includes('type="submit"'))
})

test('professional-first selection keeps field order and uses the shared displayed price', () => {
  const html = render('BookingSelection', {
    entry: 'professional', service: '1', professional: '2',
    services: profile.services, professionals: profile.professionals, priceFor: () => 0,
    onEntryChange: noop, onServiceChange: noop, onProfessionalChange: noop,
  })
  assert.ok(html.indexOf('id="booking-professional"') < html.indexOf('id="booking-service"'))
  assert.ok(html.includes('Mateo Reyes'))
  assert.ok(html.includes('$0'))
  assert.ok(!html.includes('$25.000'))
  assert.ok((html.match(/<input[^>]*value="professional"[^>]*>/)?.[0] ?? '').includes('checked'))
})

test('entry mode presents an explicit question before the choices', () => {
  const html = render('BookingSelection', {
    entry: 'service', service: '', professional: '', services: profile.services,
    professionals: profile.professionals, priceFor: item => item.price_clp,
    onEntryChange: noop, onServiceChange: noop, onProfessionalChange: noop,
  })
  assert.ok(html.includes('¿Cómo quieres comenzar tu reserva?'))
  assert.ok(html.indexOf('¿Cómo quieres comenzar tu reserva?') < html.indexOf('Por servicio'))
})

const schedule = {
  ready: true, day: '2040-02-01', firstDate: profile.first_date, lastDate: profile.last_date,
  start: '', slots: null, availabilityError: false,
  onDayChange: noop, onSlotChange: noop, onRetry: noop,
}

test('schedule uses server date bounds and only the available slots supplied by Flask', () => {
  const html = render('BookingSchedule', {
    ...schedule, start: '2040-02-01T09:30', slots: ['2040-02-01T09:00', '2040-02-01T09:30'],
  })
  assert.ok(html.includes('min="2040-02-01"'))
  assert.ok(html.includes('max="2040-02-29"'))
  assert.ok(html.includes('09:00'))
  assert.ok(html.includes('09:30'))
  assert.ok(!html.includes('11:00'))
  assert.equal((html.match(/name="booking-time"/g) ?? []).length, 2)
  assert.ok((html.match(/<input[^>]*value="2040-02-01T09:30"[^>]*>/)?.[0] ?? '').includes('checked'))
})

test('schedule shows at most 15 real slots and reveals remaining slots accessibly without losing selection', () => {
  const slots = Array.from({ length: 17 }, (_, index) => `2040-02-01T${String(9 + Math.floor(index / 4)).padStart(2, '0')}:${String(index % 4 * 15).padStart(2, '0')}`)
  const html = render('BookingSchedule', { ...schedule, slots, start: slots[16] })
  const primary = html.split('<details')[0]
  assert.equal((primary.match(/name="booking-time"/g) ?? []).length, 15)
  assert.ok(html.includes('<details'))
  const disclosure = html.match(/<summary>[\s\S]*?<\/summary>/)?.[0] ?? ''
  assert.ok(disclosure.includes('Ver más horarios'))
  assert.ok(disclosure.includes('Ver menos'))
  assert.ok(!/Ver \d+/.test(disclosure))
  assert.ok(html.includes(slots[15].slice(11)))
  assert.ok((html.match(/name="booking-time"/g) ?? []).length === 17)
  assert.ok((html.match(/<input[^>]+>/g) ?? []).some(input => input.includes(`value="${slots[16]}"`) && input.includes('checked')))
})

test('schedule does not add a reveal disclosure when there are at most 15 slots', () => {
  const slots = Array.from({ length: 15 }, (_, index) => `2040-02-01T${String(9 + Math.floor(index / 4)).padStart(2, '0')}:${String(index % 4 * 15).padStart(2, '0')}`)
  const html = render('BookingSchedule', { ...schedule, slots })
  assert.equal((html.match(/name="booking-time"/g) ?? []).length, 15)
  assert.ok(!html.includes('<details'))
})

test('schedule distinguishes prerequisites, loading, empty slots and retryable errors', () => {
  const pending = render('BookingSchedule', { ...schedule, ready: false })
  assert.ok(!pending.includes('type="date"'))
  const loading = render('BookingSchedule', schedule)
  assert.ok(loading.includes('Cargando horarios'))
  assert.ok(loading.includes('role="status"'))
  const empty = render('BookingSchedule', { ...schedule, slots: [] })
  assert.ok(empty.includes('No hay horarios disponibles'))
  assert.ok(!empty.includes('name="booking-time"'))
  const failed = render('BookingSchedule', { ...schedule, availabilityError: true })
  assert.ok(failed.includes('role="alert"'))
  assert.ok(failed.includes('Reintentar'))
})

test('contact fields render retained values and required validation only when a slot is selected', () => {
  const contact = {
    patient_rut: '12345678-5', patient_name: 'Paciente demo',
    patient_email: 'paciente@example.test', patient_phone: '+56912345678',
  }
  const html = render('BookingContact', { enabled: true, contact, onChange: noop })
  for (const value of Object.values(contact)) assert.ok(html.includes(`value="${value}"`))
  assert.equal((html.match(/required=""/g) ?? []).length, 4)
  assert.ok(html.includes('type="email"'))
  assert.ok(html.includes('type="tel"'))
  const pending = render('BookingContact', { enabled: false, contact, onChange: noop })
  assert.ok(!pending.includes('<input'))
  assert.ok(!pending.includes(contact.patient_rut))
})

test('summary shows the current displayed price including zero, not the stale catalog price', () => {
  const html = render('BookingSummary', {
    service: profile.services[0], professional: profile.professionals[0],
    day: '2040-02-01', start: '2040-02-01T09:30', price: 0,
  })
  for (const value of ['Sesión Psicológica', 'Mateo Reyes', '30 min', '01/02/2040', '09:30', '$0']) {
    assert.ok(html.includes(value), `Missing summary value: ${value}`)
  }
  assert.ok(!html.includes('$25.000'))
  const empty = render('BookingSummary', { day: '', start: '' })
  assert.ok(!empty.includes('$0'))
  assert.ok(empty.includes('Sin seleccionar'))
})

test('completion notification follows successful response parsing and is not sent for rejected JSON', async () => {
  const { parseConfirmation } = loadComponent(new URL('BookingForm.tsx', booking))
  const confirmation = { id: 7, starts_at: '2040-02-01T09:00', ends_at: '2040-02-01T09:30' }
  let notifications = 0
  const parsed = await parseConfirmation({ json: async () => confirmation }, () => { notifications += 1 })
  assert.equal(parsed, confirmation)
  assert.equal(notifications, 1)
  await assert.rejects(parseConfirmation({ json: async () => { throw new Error('invalid JSON') } }, () => { notifications += 1 }))
  assert.equal(notifications, 1)
})
