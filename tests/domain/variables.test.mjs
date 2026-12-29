import assert from 'node:assert/strict'
import test from 'node:test'
import {
  prepareSubstitutions,
  scanMarkers,
} from '../../src/lib/domain/variables.ts'

const bindings = [
  { marker: 'empresa', scope: 'global', variableId: 'empresa' },
  { marker: 'nombre', scope: 'local', variableId: 'nombre_cliente' },
]
const values = {
  global: { empresa: 'Acme SAS' },
  local: { nombre_cliente: 'Ana Pérez' },
}

test('encuentra variables únicas y todas sus apariciones', () => {
  const result = scanMarkers('{{nombre}} contrata a {{nombre}} con {{empresa}}')
  assert.deepEqual(result.markers, ['nombre', 'empresa'])
  assert.equal(result.occurrences.length, 3)
  assert.deepEqual(result.issues, [])
})

test('rechaza marcadores mal formados y respeta mayúsculas', () => {
  for (const text of [
    '{{ Nombre }}',
    '{{Nombre}}',
    '{{}}',
    '{{nombre',
    'nombre}}',
    '{{uno {{dos}}',
  ]) {
    assert.ok(scanMarkers(text).issues.length, text)
  }
})

test('resuelve alcance explícito y conserva valor exacto', () => {
  const result = prepareSubstitutions(
    '{{nombre}} / {{empresa}} / {{nombre}}',
    bindings,
    values,
  )
  assert.equal(result.ok, true)
  assert.deepEqual(result.substitutions, [
    {
      marker: 'nombre',
      scope: 'local',
      variableId: 'nombre_cliente',
      value: 'Ana Pérez',
    },
    {
      marker: 'empresa',
      scope: 'global',
      variableId: 'empresa',
      value: 'Acme SAS',
    },
  ])
})

test('no mezcla ámbitos, ignora claves heredadas y rechaza valores vacíos', () => {
  for (const missing of [
    {
      global: {},
      local: { empresa: 'ámbito incorrecto', nombre_cliente: 'Ana' },
    },
    { global: { empresa: '  ' }, local: { nombre_cliente: 'Ana' } },
    {
      global: Object.create({ empresa: 'heredado' }),
      local: { nombre_cliente: 'Ana' },
    },
  ]) {
    const result = prepareSubstitutions(
      '{{empresa}} {{nombre}}',
      bindings,
      missing,
    )
    assert.equal(result.ok, false)
    assert.ok(result.issues.some((issue) => issue.code === 'missing_value'))
  }
})

test('bloquea valores con delimitadores para evitar reemplazos encadenados', () => {
  const result = prepareSubstitutions('{{empresa}} {{nombre}}', bindings, {
    global: { empresa: 'Empresa {{nombre}}' },
    local: { nombre_cliente: 'Ana' },
  })
  assert.equal(result.ok, false)
  assert.ok(result.issues.some((issue) => issue.code === 'unsafe_value'))
})

test('detecta vínculos duplicados, faltantes y eliminados de la plantilla', () => {
  const result = prepareSubstitutions(
    '{{empresa}} {{ciudad}}',
    [...bindings, bindings[0]],
    values,
  )
  assert.equal(result.ok, false)
  for (const code of [
    'duplicate_binding',
    'missing_binding',
    'unused_binding',
  ]) {
    assert.ok(
      result.issues.some((issue) => issue.code === code),
      code,
    )
  }
})

test('rechaza vínculos sin identificador y no devuelve sustituciones parciales', () => {
  const result = prepareSubstitutions(
    '{{empresa}}',
    [{ marker: 'empresa', scope: 'global', variableId: ' ' }],
    values,
  )
  assert.equal(result.ok, false)
  assert.ok(result.issues.some((issue) => issue.code === 'invalid_binding'))
  assert.equal('substitutions' in result, false)
})
