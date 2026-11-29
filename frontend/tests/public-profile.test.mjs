import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { createRequire } from 'node:module'
import { basename } from 'node:path'
import test from 'node:test'
import { createElement } from 'react'
import { renderToStaticMarkup } from 'react-dom/server'
import ts from 'typescript'

const require = createRequire(import.meta.url)

// Compile the actual component in memory; do not generate files in the worktree.
function components() {
  const source = readFileSync(new URL('../src/PublicProfile.tsx', import.meta.url), 'utf8')
  const { outputText } = ts.transpileModule(source, {
    compilerOptions: { jsx: ts.JsxEmit.ReactJSX, module: ts.ModuleKind.CommonJS },
  })
  const module = { exports: {} }
  const resolve = name => name.endsWith('.jpg') ? `/assets/${basename(name)}` : require(name)
  new Function('require', 'module', 'exports', outputText)(resolve, module, module.exports)
  return module.exports
}

const profile = {
  name: 'Centro de prueba', description: 'Descripción vigente del centro.',
  opens_at: '10:00', closes_at: '17:30',
  services: [
    { id: 1, name: 'Sesión Psicológica', price_clp: 25000, duration_minutes: 30 },
    { id: 6, name: 'Servicio nuevo', price_clp: 0, duration_minutes: 20 },
  ],
  professionals: [{ id: 1, name: 'Elena Vidal' }, { id: 40, name: 'Ana Pérez' }],
}
const formatPrice = price => new Intl.NumberFormat('es-CL', {
  style: 'currency', currency: 'CLP',
}).format(price)

test('uses current center, hours and all supplied services with prices and duration', () => {
  const { PublicProfile } = components()
  const html = renderToStaticMarkup(createElement(PublicProfile, { profile, formatPrice }))
  for (const value of [profile.name, profile.description, '10:00', '17:30',
    'Sesión Psicológica', 'Servicio nuevo', '$25.000', '$0', '30 min', '20 min']) {
    assert.ok(html.includes(value), `Missing profile value: ${value}`)
  }
  assert.ok(!html.includes('09:00'))
})

test('shows existing professional names, fictional imagery and initials for missing images', () => {
  const { PublicProfile } = components()
  const html = renderToStaticMarkup(createElement(PublicProfile, { profile, formatPrice }))
  assert.ok(html.includes('Elena Vidal'))
  assert.ok(html.includes('Ana Pérez'))
  assert.ok(html.includes('/assets/elena-demo.jpg'))
  assert.match(html, />AP</)
  assert.match(html, /[Ii]mágenes.*ficticias/)
})

test('booking links reach the existing booking region without replacing its child', () => {
  const { PublicProfile } = components()
  const form = createElement('form', { 'data-existing-booking': 'true' }, 'Formulario existente')
  const html = renderToStaticMarkup(createElement(PublicProfile, { profile, formatPrice }, form))
  assert.ok(html.includes('href="#reservar"'))
  for (const section of ['servicios', 'profesionales', 'reservar']) {
    assert.ok(html.includes(`id="${section}"`))
  }
  assert.equal((html.match(/data-existing-booking/g) ?? []).length, 1)
  assert.ok(html.includes('href="/agenda"'))
})

test('loading and errors do not invent public center data or services', () => {
  const { PublicProfile } = components()
  const loading = renderToStaticMarkup(createElement(PublicProfile, { profile: null, formatPrice }))
  assert.ok(loading.includes('role="status"'))
  assert.ok(loading.includes('Cargando el perfil del centro'))
  const failed = renderToStaticMarkup(createElement(PublicProfile, {
    profile: null, failed: true, formatPrice,
  }))
  assert.ok(failed.includes('role="alert"'))
  assert.ok(failed.includes('No se pudo cargar el perfil'))
  for (const html of [loading, failed]) {
    assert.ok(!html.includes('Sesión Psicológica'))
    assert.ok(!html.includes('id="reservar"'))
  }
})
