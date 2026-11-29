import { loadComponent } from './component-loader.mjs'

// Drive real handlers with a deterministic hook scheduler; this does not emulate a DOM.
export function mount(file, name, props) {
  const states = [], dependencies = [], effects = [], cleanups = []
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
        effects.push(() => { cleanups[index]?.(); cleanups[index] = effect() })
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

export function find(node, predicate) {
  if (!node || typeof node !== 'object') return null
  if (predicate(node)) return node
  for (const child of [node.props?.children].flat(Infinity)) {
    const result = find(child, predicate)
    if (result) return result
  }
  return null
}
