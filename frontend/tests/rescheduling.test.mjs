import assert from 'node:assert/strict'
import test from 'node:test'
import { createElement } from 'react'
import { renderToStaticMarkup } from 'react-dom/server'
import { loadComponent } from './component-loader.mjs'
import { mount, find } from './hook-harness.mjs'

const appointment = { id: 7, starts_at: '2026-06-01T09:00', patient_name: 'Paciente',
  service_name: 'Consulta', professional_name: 'Profesional', cancelled_at: null }
const { AppointmentTable } = loadComponent(new URL('../src/components/panel/AppointmentTable.tsx', import.meta.url))

test('rescheduling action respects role, cancelled status and coordinated pending actions', () => {
  for (const role of ['admin', 'member', 'limited']) {
    const html = renderToStaticMarkup(createElement(AppointmentTable, {
      account: { role }, appointments: [appointment, { ...appointment, id: 8, cancelled_at: '2026-05-01' }],
      cancelling: null, canCancel: role !== 'limited', onCancel() {}, onReschedule() {}, actionsDisabled: true,
    }))
    assert.equal((html.match(/>Reagendar<\/button>/g) ?? []).length, role === 'limited' ? 0 : 1)
    assert.equal((html.match(/disabled=""/g) ?? []).length, role === 'limited' ? 0 : 2)
    assert.equal(html.includes('Acciones'), role !== 'limited')
  }
})

test('rescheduling form uses server slots, handles a conflict and reports the confirmed move', async t => {
  const posts = []
  const slots = ['2026-06-01T09:00', '2026-06-01T10:00']
  let saved
  t.mock.method(globalThis, 'fetch', async (url, options = {}) => {
    if (!options.method) return { ok: true, json: async () => ({ first_date: '2026-06-01', last_date: '2026-06-30',
      date: '2026-06-01', duration_minutes: 30, slots }) }
    posts.push({ url, body: JSON.parse(options.body) })
    return posts.length === 1
      ? { status: 409, ok: false, json: async () => ({ error: 'slot_unavailable' }) }
      : { status: 200, ok: true, json: async () => ({ id: 7, starts_at: slots[1], ends_at: '2026-06-01T10:30' }) }
  })
  const view = mount('panel/RescheduleForm.tsx', 'RescheduleForm', { appointment, onClose() {}, onSaved(value) { saved = value } })
  view.render()
  await view.effects()
  let tree = view.render()
  const date = find(tree, node => node.type === 'input' && node.props.type === 'date')
  assert.equal(date.props.min, '2026-06-01')
  assert.equal(date.props.max, '2026-06-30')
  let select = find(tree, node => node.type === 'select')
  assert.equal(select.props.value, '')
  select.props.onChange({ target: { value: slots[1] } })
  await find(view.render(), node => node.type === 'form').props.onSubmit({ preventDefault() {} })
  tree = view.render()
  assert.match(find(tree, node => node.props?.role === 'alert').props.children, /no está disponible/)
  assert.equal(saved, undefined)
  assert.equal(find(tree, node => node.type === 'select').props.value, '')
  await view.effects()
  tree = view.render()
  select = find(tree, node => node.type === 'select')
  select.props.onChange({ target: { value: slots[1] } })
  await find(view.render(), node => node.type === 'form').props.onSubmit({ preventDefault() {} })
  assert.deepEqual(posts[1], { url: '/api/appointments/7/reschedule', body: { starts_at: slots[1] } })
  assert.deepEqual(saved, { id: 7, starts_at: slots[1], ends_at: '2026-06-01T10:30' })
})

test('agenda applies a confirmed move, reorders rows and closes its editor without changing other data', async t => {
  const previousWindow = globalThis.window
  globalThis.window = { addEventListener() {}, removeEventListener() {}, confirm: () => true }
  t.after(() => { globalThis.window = previousWindow })
  t.mock.method(globalThis, 'fetch', async url => ({ ok: true, json: async () => url === '/api/session'
    ? { role: 'admin', professional_id: 1, name: 'Admin' }
    : { appointments: [appointment, { ...appointment, id: 8, starts_at: '2026-06-01T10:00' }] } }))
  const view = mount('panel/Panel.tsx', 'Agenda', {})
  view.render()
  await view.effects()
  let tree = view.render()
  tree.props.onReschedule(7)
  tree = view.render()
  assert.equal(tree.props.actionsDisabled, true)
  assert.equal(tree.props.rescheduleEditor.props.appointment.id, 7)
  tree.props.rescheduleEditor.props.onSaved({ id: 7, starts_at: '2026-06-01T11:00', ends_at: '2026-06-01T11:30' })
  tree = view.render()
  assert.equal(tree.props.rescheduleEditor, null)
  assert.equal(tree.props.actionsDisabled, false)
  assert.deepEqual(tree.props.appointments.map(item => item.id), [8, 7])
  assert.deepEqual(tree.props.appointments[1], { ...appointment, starts_at: '2026-06-01T11:00' })
  assert.match(tree.props.rescheduleMessage, /Cita reagendada/)
})

test('date changes discard the selected time and ignore aborted availability responses', async t => {
  const pending = []
  t.mock.method(globalThis, 'fetch', (url, options) => new Promise(resolve => { pending.push({ url, options, resolve }) }))
  const data = { first_date: '2026-06-01', last_date: '2026-06-30', date: '2026-06-01', duration_minutes: 30,
    slots: ['2026-06-01T10:00'] }
  const view = mount('panel/RescheduleForm.tsx', 'RescheduleForm', { appointment, onClose() {}, onSaved() {} })
  view.render()
  await view.effects()
  pending[0].resolve({ ok: true, json: async () => data })
  await new Promise(resolve => setImmediate(resolve))
  let tree = view.render()
  find(tree, node => node.type === 'select').props.onChange({ target: { value: data.slots[0] } })
  find(tree, node => node.type === 'input').props.onChange({ target: { value: '2026-06-02' } })
  view.render()
  await view.effects()
  tree = view.render()
  assert.equal(find(tree, node => node.type === 'select').props.value, '')
  find(tree, node => node.type === 'input').props.onChange({ target: { value: '2026-06-03' } })
  view.render()
  await view.effects()
  assert.equal(pending[1].options.signal.aborted, true)
  pending[2].resolve({ ok: true, json: async () => ({ ...data, date: '2026-06-03', slots: ['2026-06-03T11:00'] }) })
  pending[1].resolve({ ok: true, json: async () => ({ ...data, date: '2026-06-02', slots: ['2026-06-02T09:00'] }) })
  await new Promise(resolve => setImmediate(resolve))
  tree = view.render()
  const html = renderToStaticMarkup(tree)
  assert.match(html, /2026-06-03T11:00/)
  assert.doesNotMatch(html, /2026-06-02T09:00/)
})

test('network failure preserves selection; pending prevents duplicates; retry saves', async t => {
  const data = { date: '2026-06-02', first_date: '2026-06-01', last_date: '2026-06-30',
    duration_minutes: 30, slots: ['2026-06-02T11:00'] }
  let rejectPost
  let posts = 0
  const saved = []
  t.mock.method(globalThis, 'fetch', async (url, options = {}) => {
    if (!options.method) return { ok: true, json: async () => data }
    posts++
    if (posts === 1) return await new Promise((resolve, reject) => { rejectPost = reject })
    return { ok: true, json: async () => ({ id: 7, starts_at: data.slots[0], ends_at: '2026-06-02T11:30' }) }
  })
  const view = mount('panel/RescheduleForm.tsx', 'RescheduleForm', {
    appointment, onClose() {}, onSaved: value => saved.push(value),
  })
  const form = () => find(view.render(), node => node.type === 'form')
  const event = { preventDefault() {} }
  view.render()
  await view.effects()
  find(view.render(), node => node.type === 'select').props.onChange({ target: { value: data.slots[0] } })
  const pending = form().props.onSubmit(event)
  assert.equal(form().props['aria-busy'], true)
  assert.equal(find(view.render(), node => node.type === 'fieldset').props.disabled, true)
  await form().props.onSubmit(event)
  assert.equal(posts, 1)
  rejectPost(Error('offline'))
  await pending
  assert.equal(saved.length, 0)
  assert.match(find(view.render(), node => node.props?.role === 'alert').props.children, /Recarga la página/)
  assert.equal(find(view.render(), node => node.type === 'select').props.value, data.slots[0])
  assert.equal(form().props['aria-busy'], false)
  await form().props.onSubmit(event)
  assert.equal(posts, 2)
  assert.equal(saved[0].starts_at, data.slots[0])
})
