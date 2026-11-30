import assert from 'node:assert/strict'
import test from 'node:test'
import { createElement } from 'react'
import { renderToStaticMarkup } from 'react-dom/server'
import { loadComponent } from './component-loader.mjs'
import { mount, find } from './hook-harness.mjs'

const profile = {
  name: 'Centro de prueba', description: '', opens_at: '09:00', closes_at: '18:00',
  first_date: '2040-02-01', last_date: '2040-02-29', terms_text: 'Condiciones', terms_version: 1,
  services: [
    { id: 3, name: 'Sesión Psicológica', price_clp: 25000, duration_minutes: 30 },
    { id: 4, name: 'Consulta', price_clp: 30000, duration_minutes: 45 },
  ],
  professionals: [{ id: 7, name: 'Elena Vidal' }, { id: 8, name: 'Mateo Reyes' }],
}
const { BookingPage } = loadComponent(new URL('../src/components/booking/BookingPage.tsx', import.meta.url))
const render = search => renderToStaticMarkup(createElement(BookingPage, { profile, search }))
const field = (html, id) => html.match(new RegExp(`<select[^>]*id="${id}"[\\s\\S]*?<\\/select>`))?.[0] ?? ''

for (const [kind, id, other] of [['service', 3, 'professional'], ['professional', 7, 'service']]) {
  test(`${kind} intent selects its catalog item and leaves the other choice empty`, () => {
    const html = render(`?${kind}_id=${id}`)
    assert.match(html, new RegExp(`<input(?=[^>]*value="${kind}")(?=[^>]*checked="")[^>]*>`))
    assert.ok(field(html, `booking-${kind}`).includes(`<option value="${id}" selected="">`))
    assert.ok(field(html, `booking-${other}`).includes('<option value="" selected="">'))
    assert.ok(html.indexOf(`id="booking-${kind}"`) < html.indexOf(`id="booking-${other}"`))
    assert.doesNotMatch(html, /type="date"|type="submit"/)
  })
}

test('missing, stale, malformed or ambiguous intent preserves the generic booking form', () => {
  for (const search of ['', '?utm_source=demo', '?service_id=999', '?professional_id=999',
    '?service_id=', '?service_id=-3', '?service_id=3.0', '?service_id=3e0', '?service_id=abc',
    '?professional_id=7&professional_id=8', '?service_id=3&service_id=3',
    '?service_id=3&professional_id=7', '?service_id=3&professional_id=']) {
    const html = render(search)
    assert.match(html, /<input(?=[^>]*value="service")(?=[^>]*checked="")[^>]*>/, search)
    assert.ok(field(html, 'booking-service').includes('<option value="" selected="">'), search)
    assert.equal(field(html, 'booking-professional'), '', search)
  }
  assert.equal(render('?service_id=3&utm_source=demo'), render('?service_id=3'))
})

for (const [kind, id, replacement, other] of [['service', 3, 4, 'professional'], ['professional', 7, 8, 'service']]) {
  test(`${kind} preselection stays editable and is not restored after mode changes`, async () => {
    const form = mount('booking/BookingForm.tsx', 'BookingForm', { profile, search: `?${kind}_id=${id}` })
    const selection = tree => find(tree, node => node.type?.name === 'BookingSelection').props
    const schedule = tree => find(tree, node => node.type?.name === 'BookingSchedule').props
    let tree = form.render()
    const originalFetch = globalThis.fetch
    let requests = 0
    globalThis.fetch = async () => { requests++; throw new Error('Unexpected availability request') }
    try {
      assert.equal(selection(tree)[kind], String(id))
      await form.effects()
      assert.equal(requests, 0)
      selection(tree)[kind === 'service' ? 'onServiceChange' : 'onProfessionalChange'](String(replacement))
      tree = form.render()
      assert.equal(selection(tree)[kind], String(replacement))
      assert.equal(selection(tree)[other], '')
      selection(tree).onEntryChange(other)
      tree = form.render()
      assert.equal(selection(tree).entry, other)
      assert.equal(selection(tree).service, '')
      assert.equal(selection(tree).professional, '')
      assert.equal(schedule(tree).day, '')
      assert.equal(schedule(tree).start, '')
      assert.equal(schedule(tree).ready, false)
      selection(tree).onEntryChange(kind)
      tree = form.render()
      assert.equal(selection(tree)[kind], '')
      await form.effects()
      assert.equal(requests, 0)
    } finally {
      globalThis.fetch = originalFetch
    }
  })
}
