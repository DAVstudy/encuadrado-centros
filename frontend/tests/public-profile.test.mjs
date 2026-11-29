import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { createRequire } from 'node:module'
import { basename } from 'node:path'
import test from 'node:test'
import { createElement } from 'react'
import { renderToStaticMarkup } from 'react-dom/server'
import ts from 'typescript'

const require = createRequire(import.meta.url)
const publicComponents = new URL('../src/components/public-profile/', import.meta.url)

// Compile the actual component in memory; do not generate files in the worktree.
function components(file = new URL('PublicProfile.tsx', publicComponents)) {
  const source = readFileSync(file, 'utf8')
  const { outputText } = ts.transpileModule(source, {
    compilerOptions: { jsx: ts.JsxEmit.ReactJSX, module: ts.ModuleKind.CommonJS },
  })
  const module = { exports: {} }
  const resolve = name => /\.(jpg|png|svg)$/.test(name)
    ? `/assets/${basename(name)}`
    : name.startsWith('./') ? components(new URL(`${name}.tsx`, file)) : require(name)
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

test('shows existing professional names, supplied imagery and initials for missing images', () => {
  const { PublicProfile } = components()
  const html = renderToStaticMarkup(createElement(PublicProfile, { profile, formatPrice }))
  assert.ok(html.includes('Elena Vidal'))
  assert.ok(html.includes('Ana Pérez'))
  assert.ok(html.includes('/assets/elena-demo.jpg'))
  assert.match(html, />AP</)
  assert.ok(!html.includes('generadas con IA'))
})

test('navigation has the supplied logo and four icons without losing accessible destinations', () => {
  const { PublicProfile } = components()
  const html = renderToStaticMarkup(createElement(PublicProfile, { profile, formatPrice }))
  const header = html.match(/<header[\s\S]*?<\/header>/)?.[0] ?? ''
  assert.match(header, /src="\/assets\/logo-demo.png"/)
  for (const [label, target, icon] of [
    ['Servicios', '#servicios', 'cuidado-de-la-salud.png'],
    ['Profesionales', '#profesionales', 'equipo-medico.png'],
    ['Agendar una cita', '#reservar', 'agenda.png'],
    ['Acceso Profesionales', '/agenda', 'administracion.png'],
  ]) {
    const link = header.match(new RegExp(`<a[^>]*href="${target}"[^>]*>[\\s\\S]*?<\\/a>`))?.[0] ?? ''
    assert.ok(link.includes(`aria-label="${label}"`), `Missing accessible name: ${label}`)
    assert.ok(link.includes(`/assets/${icon}`), `Missing supplied icon: ${icon}`)
  }
})

test('standalone hero uses current center data without visible fictional-image captions', () => {
  const { PublicHero } = components(new URL('PublicHero.tsx', publicComponents))
  const html = renderToStaticMarkup(createElement(PublicHero, { profile }))
  assert.match(html, /<h1[^>]*id="public-title"[^>]*>Centro de prueba<\/h1>/)
  assert.ok(html.includes(profile.description))
  assert.ok(html.includes('10:00'))
  assert.ok(html.includes('17:30'))
  assert.ok(!html.includes('figcaption'))
  assert.ok(!html.includes('generada con IA'))
})

test('service headings keep duration inside the title and preserve the user scheduling buttons', () => {
  const { PublicProfile } = components()
  const html = renderToStaticMarkup(createElement(PublicProfile, { profile, formatPrice }))
  assert.match(html, /<h3 class="public-service-heading"><span[^>]*>Sesión Psicológica<\/span>\s*<span class="public-duration">30 min<\/span><\/h3>/)
  assert.match(html, /<a class="public-button" href="#reservar"[^>]*>Agendar<\/a>/)
  assert.ok(html.includes('Contamos con distintos servicios enfocados en tu bienestar'))
  assert.ok(html.includes('Profesionales con trayectoria clínica'))
  assert.ok(html.includes('Medicina Integrativa'))
  assert.ok(!html.includes('Imagen ficticia'))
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

for (const [file, name, props, region] of [
  ['PublicHeader', 'PublicHeader', { name: profile.name, showSections: true }, /<header[\s\S]*?<\/header>/],
  ['ServicesSection', 'ServicesSection', { services: profile.services, formatPrice }, /<section id="servicios"[\s\S]*?<\/section>/],
  ['ProfessionalsSection', 'ProfessionalsSection', { professionals: profile.professionals }, /<section id="profesionales"[\s\S]*?<\/section>/],
]) {
  test(`${name} renders the same content independently and inside the public profile`, () => {
    const { PublicProfile } = components()
    const section = components(new URL(`${file}.tsx`, publicComponents))[name]
    const standalone = renderToStaticMarkup(createElement(section, props)).match(region)?.[0]
    const composed = renderToStaticMarkup(createElement(PublicProfile, { profile, formatPrice })).match(region)?.[0]
    assert.ok(standalone, `Missing section: ${name}`)
    assert.equal(standalone, composed)
  })
}
