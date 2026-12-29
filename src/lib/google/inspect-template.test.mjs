import { test } from 'node:test'
import assert from 'node:assert/strict'
import { parseDocumentId, inspectTemplate } from './inspect-template.ts'

const document = {
  title: 'Plantilla',
  revisionId: 'rev1',
  body: {
    content: [
      {
        paragraph: {
          elements: [{ textRun: { content: 'Hola {{nombre}} y {{nombre}}' } }],
        },
      },
    ],
  },
}

test('acepta enlaces y referencias oficiales, rechaza dominios distintos', () => {
  const id = 'abcd1234567890'
  assert.equal(parseDocumentId(id), id)
  assert.equal(
    parseDocumentId(`https://docs.google.com/document/d/${id}/edit?tab=t.0`),
    id,
  )
  assert.throws(() =>
    parseDocumentId(`https://docs.google.com.evil.test/document/d/${id}/edit`),
  )
  assert.throws(() =>
    parseDocumentId('https://drive.google.com/file/d/abcd1234567890/view'),
  )
})

test('extrae marcadores y exige una revisión accesible', () => {
  assert.deepEqual(inspectTemplate(document), {
    name: 'Plantilla',
    revisionId: 'rev1',
    markers: ['nombre'],
  })
  assert.throws(() => inspectTemplate({ ...document, revisionId: undefined }))
})
