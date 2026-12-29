import assert from 'node:assert/strict'
import { test } from 'node:test'
import { findMarkers, generatePdf } from './generate-pdf.ts'

const text = (value) => ({
  paragraph: { elements: [{ textRun: { content: value } }] },
})
const doc = (...blocks) => ({
  tabs: [{ documentTab: { body: { content: blocks } } }],
})

function fakeGateway(
  template = doc(text('Hola {{nombre}}. Otra vez {{nombre}}.')),
) {
  let current = structuredClone(template)
  const events = []
  return {
    events,
    async copyDocument(id) {
      events.push(['copy', id])
      return 'copy_id'
    },
    async readDocument(id) {
      events.push(['read', id])
      return structuredClone(current)
    },
    async replaceText(id, replacements) {
      events.push(['replace', id])
      let serialized = JSON.stringify(current)
      const counts = replacements.map(({ marker, value }) => {
        const pieces = serialized.split(marker)
        serialized = pieces.join(value)
        return pieces.length - 1
      })
      current = JSON.parse(serialized)
      return counts
    },
    async exportPdf(id) {
      events.push(['export', id])
      return new Uint8Array([37, 80, 68, 70, 45])
    },
    async deleteCopy(id) {
      events.push(['delete', id])
    },
  }
}

test('detecta variables en pestañas y celdas de tablas, y no cuenta el cuerpo legado', () => {
  const document = {
    ...doc({
      table: {
        tableRows: [{ tableCells: [{ content: [text('{{nombre}}')] }] }],
      },
    }),
    body: { content: [text('{{nombre}}')] },
  }
  assert.equal(findMarkers(document).get('nombre'), 1)
})

test('rechaza marcadores divididos por formato', () => {
  const document = doc({
    paragraph: {
      elements: [
        { textRun: { content: '{{nom' } },
        { textRun: { content: 'bre}}' } },
      ],
    },
  })
  assert.throws(() => findMarkers(document), { code: 'SPLIT_MARKER' })
})

test('genera solo desde copia y la elimina', async () => {
  const gateway = fakeGateway()
  const result = await generatePdf(gateway, 'template_id', { nombre: 'Ana' })
  assert.equal(result.cleanup, 'deleted')
  assert.deepEqual(
    gateway.events.map((e) => e[0]),
    ['copy', 'read', 'replace', 'read', 'export', 'delete'],
  )
  assert.ok(
    gateway.events
      .filter((e) => e[0] !== 'copy')
      .every((e) => e[1] === 'copy_id'),
  )
})

test('faltantes, marcadores anidados y fallos de reemplazo bloquean exportación y limpian', async () => {
  for (const values of [{}, { nombre: '{{otro}}' }]) {
    const gateway = fakeGateway()
    await assert.rejects(generatePdf(gateway, 'template_id', values))
    assert.ok(!gateway.events.some((e) => e[0] === 'export'))
    assert.deepEqual(gateway.events.at(-1), ['delete', 'copy_id'])
  }
  const mismatch = fakeGateway()
  mismatch.replaceText = async () => [0]
  await assert.rejects(
    generatePdf(mismatch, 'template_id', { nombre: 'Ana' }),
    { code: 'REPLACEMENT_MISMATCH' },
  )
  assert.ok(!mismatch.events.some((e) => e[0] === 'export'))
})

test('informa explícitamente cuando falla la limpieza', async () => {
  const gateway = fakeGateway()
  gateway.deleteCopy = async () => {
    throw Error('network')
  }
  const result = await generatePdf(gateway, 'template_id', { nombre: 'Ana' })
  assert.equal(result.cleanup, 'failed')
  assert.equal(result.temporaryCopyId, 'copy_id')
})

test('rechaza aperturas con tres llaves, como el parser del dominio', () => {
  assert.throws(() => findMarkers(doc(text('Hola {{{nombre}}}'))), {
    code: 'INVALID_MARKER',
  })
  assert.equal(findMarkers(doc(text('Hola {{nombre}}'))).get('nombre'), 1)
})

test('detecta cambios de plantilla antes y durante la copia y no exporta', async () => {
  for (const revisions of [['nueva'], ['esperada', 'nueva']]) {
    const gateway = fakeGateway()
    const originalRead = gateway.readDocument
    gateway.readDocument = async (id) => {
      if (id === 'template_id') return { revisionId: revisions.shift() }
      return originalRead(id)
    }
    await assert.rejects(
      generatePdf(gateway, 'template_id', { nombre: 'Ana' }, 'esperada'),
      { code: 'TEMPLATE_CHANGED' },
    )
    assert.ok(!gateway.events.some((event) => event[0] === 'export'))
    if (gateway.events.some((event) => event[0] === 'copy'))
      assert.deepEqual(gateway.events.at(-1), ['delete', 'copy_id'])
  }
})
