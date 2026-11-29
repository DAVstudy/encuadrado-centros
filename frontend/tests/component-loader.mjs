import { existsSync, readFileSync } from 'node:fs'
import { createRequire } from 'node:module'
import { basename } from 'node:path'
import ts from 'typescript'

const require = createRequire(import.meta.url)

// Compile the actual component in memory; do not generate files in the worktree.
export function loadComponent(file, overrides = {}) {
  const { outputText } = ts.transpileModule(readFileSync(file, 'utf8'), {
    compilerOptions: { jsx: ts.JsxEmit.ReactJSX, module: ts.ModuleKind.CommonJS },
  })
  const module = { exports: {} }
  const resolve = name => {
    if (Object.hasOwn(overrides, name)) return overrides[name]
    if (/\.(jpg|png|svg)$/.test(name)) return `/assets/${basename(name)}`
    if (!name.startsWith('.')) return require(name)
    const tsx = new URL(`${name}.tsx`, file)
    return loadComponent(existsSync(tsx) ? tsx : new URL(`${name}.ts`, file), overrides)
  }
  new Function('require', 'module', 'exports', outputText)(resolve, module, module.exports)
  return module.exports
}
