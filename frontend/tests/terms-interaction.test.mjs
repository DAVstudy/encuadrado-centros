import assert from 'node:assert/strict'
import test from 'node:test'
import { loadComponent } from './component-loader.mjs'

// Drive the real component handlers with a deterministic hook scheduler, without a DOM.
function mount(file, name, props) {
  const states = [], dependencies = [], effects = []
  let cursor = 0
  const hooks = {
    useState(initial) {
      const index = cursor++
      if (!(index in states)) states[index] = initial
      return [states[index], value => { states[index] = typeof value === 'function' ? value(states[index]) : value }]
    },
    useEffect(effect, deps) {
      const index = cursor++
      if (!dependencies[index] || deps.some((value, i) => value !== dependencies[index][i])) {
        dependencies[index] = deps
        effects.push(effect)
      }
    },
  }
  const Component = loadComponent(new URL(`../src/components/${file}`, import.meta.url), { react: hooks })[name]
  return {
    render() { cursor = 0; return Component(props) },
    async effects() {
      effects.splice(0).forEach(effect => effect())
      await new Promise(resolve => setImmediate(resolve))
    },
  }
}

function find(node, predicate) {
  if (!node || typeof node !== 'object') return null
  if (predicate(node)) return node
  for (const child of [node.props?.children].flat(Infinity)) {
    const result = find(child, predicate)
    if (result) return result
  }
  return null
}
const component = (tree, name) => find(tree, node => node.type?.name === name)
const element = (tree, type) => find(tree, node => node.type === type)
const event = { preventDefault() {} }

test('stale terms require reacceptance, retain selection/contact, and send current consent on retry', async t => {
  const profile = {
    services: [{ id: 1, name: 'Consulta', price_clp: 25000, duration_minutes: 30 }],
    professionals: [{ id: 2, name: 'Profesional' }], first_date: '2040-02-01', last_date: '2040-02-29',
    terms_text: 'Primera versión', terms_version: 1,
  }
  const posts = []
  t.mock.method(globalThis, 'fetch', async (url, options = {}) => {
    if (!options.method) return { ok: true, json: async () => ({ slots: ['2040-02-01T09:00'] }) }
    posts.push(JSON.parse(options.body))
    return posts.length === 1
      ? { status: 409, json: async () => ({ error: 'terms_changed', terms_text: 'Texto actualizado', terms_version: 2 }) }
      : { ok: true, status: 201, json: async () => ({ id: 7 }) }
  })
  const view = mount('booking/BookingForm.tsx', 'BookingForm', { profile })
  let tree = view.render()
  component(tree, 'BookingSelection').props.onServiceChange('1')
  tree = view.render()
  component(tree, 'BookingSelection').props.onProfessionalChange('2')
  tree = view.render()
  component(tree, 'BookingSchedule').props.onDayChange('2040-02-01')
  view.render()
  await view.effects()
  tree = view.render()
  component(tree, 'BookingSchedule').props.onSlotChange('2040-02-01T09:00')
  const contact = { patient_name: 'Paciente', patient_email: 'demo@example.test', patient_phone: '555', patient_rut: '6-K' }
  for (const [field, value] of Object.entries(contact)) {
    tree = view.render()
    component(tree, 'BookingContact').props.onChange(field, value)
  }
  tree = view.render()
  assert.equal(component(tree, 'BookingTerms').props.accepted, false)
  await tree.props.onSubmit(event)
  assert.equal(posts.length, 0)
  component(tree, 'BookingTerms').props.onChange(true)
  await view.render().props.onSubmit(event)
  tree = view.render()
  assert.deepEqual(component(tree, 'BookingTerms').props.text, 'Texto actualizado')
  assert.equal(component(tree, 'BookingTerms').props.accepted, false)
  assert.equal(component(tree, 'BookingSelection').props.service, '1')
  assert.equal(component(tree, 'BookingSelection').props.professional, '2')
  assert.equal(component(tree, 'BookingSchedule').props.day, '2040-02-01')
  assert.equal(component(tree, 'BookingSchedule').props.start, '2040-02-01T09:00')
  assert.deepEqual(component(tree, 'BookingContact').props.contact, contact)
  assert.match(find(tree, node => node.props?.role === 'alert').props.children, /cambiaron/)
  assert.equal(element(tree, 'button').props.disabled, true)
  await tree.props.onSubmit(event)
  assert.equal(posts.length, 1)
  component(tree, 'BookingTerms').props.onChange(true)
  await view.render().props.onSubmit(event)
  assert.deepEqual(posts[1], { service_id: 1, professional_id: 2, starts_at: '2040-02-01T09:00',
    expected_price_clp: 25000, ...contact, terms_accepted: true, terms_version: 2 })
  assert.equal(view.render().type.name, 'BookingReceipt')
})

test('admin loads and saves center terms while limited sees no editor', async t => {
  const settings = { name: 'Centro', description: '', opens_at: '09:00', closes_at: '18:00',
    terms_text: 'Texto original', terms_version: 1 }
  let saved
  t.mock.method(globalThis, 'fetch', async (url, options = {}) => {
    if (options.method === 'PUT') saved = JSON.parse(options.body)
    return { ok: true, json: async () => saved ? { ...saved, terms_version: 2 } : settings }
  })
  const admin = mount('panel/Panel.tsx', 'CenterEditor', {})
  admin.render()
  await admin.effects()
  let tree = admin.render()
  const textarea = find(tree, node => node.type === 'textarea' && node.props.maxLength === 10000)
  assert.equal(textarea.props.value, 'Texto original')
  textarea.props.onChange({ target: { value: 'Texto editado' } })
  await element(admin.render(), 'form').props.onSubmit(event)
  assert.equal(saved.terms_text, 'Texto editado')
  tree = admin.render()
  assert.equal(find(tree, node => node.type === 'textarea' && node.props.maxLength === 10000).props.value, 'Texto editado')
  const limited = mount('panel/Panel.tsx', 'CenterEditor', { readOnly: true })
  limited.render()
  await limited.effects()
  assert.equal(limited.render().type.name, 'CenterSettingsReadView')
})
