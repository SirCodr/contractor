import { test } from 'node:test'
import assert from 'node:assert/strict'
import { randomUUID } from 'node:crypto'
import { Pool } from 'pg'
import nextEnv from '@next/env'
const { loadEnvConfig } = nextEnv
loadEnvConfig(process.cwd())

test('datos de cada usuario se recuperan y modifican solo con su dueño', async () => {
  assert.ok(
    process.env.DATABASE_URL,
    'DATABASE_URL es necesaria para esta prueba optativa',
  )
  const pool = new Pool({ connectionString: process.env.DATABASE_URL })
  const client = await pool.connect()
  const ownerA = `test-${randomUUID()}`
  const ownerB = `test-${randomUUID()}`
  const variableId = randomUUID()
  const templateId = randomUUID()
  try {
    await client.query('BEGIN')
    for (const id of [ownerA, ownerB]) {
      await client.query(
        'INSERT INTO "user" (id,name,email,"emailVerified") VALUES($1,$2,$3,false)',
        [id, 'Prueba sintética', `${id}@example.invalid`],
      )
    }
    await client.query(
      'INSERT INTO forma_variables(id,owner_id,key,label,value) VALUES($1,$2,$3,$4,$5)',
      [variableId, ownerA, 'nombre', 'Nombre', 'Ejemplo'],
    )
    await client.query(
      'INSERT INTO forma_templates(id,owner_id,google_file_id,name,revision_id) VALUES($1,$2,$3,$4,$5)',
      [
        templateId,
        ownerA,
        'archivo_sintetico',
        'Plantilla sintética',
        'revision_sintetica',
      ],
    )
    const otherVariables = await client.query(
      'SELECT id FROM forma_variables WHERE id=$1 AND owner_id=$2',
      [variableId, ownerB],
    )
    const otherTemplate = await client.query(
      'SELECT id FROM forma_templates WHERE id=$1 AND owner_id=$2',
      [templateId, ownerB],
    )
    const update = await client.query(
      'UPDATE forma_variables SET value=$1 WHERE id=$2 AND owner_id=$3 RETURNING id',
      ['intruso', variableId, ownerB],
    )
    assert.equal(otherVariables.rowCount, 0)
    assert.equal(otherTemplate.rowCount, 0)
    assert.equal(update.rowCount, 0)
    const own = await client.query(
      'SELECT value FROM forma_variables WHERE id=$1 AND owner_id=$2',
      [variableId, ownerA],
    )
    assert.equal(own.rows[0].value, 'Ejemplo')
  } finally {
    await client.query('ROLLBACK')
    client.release()
    await pool.end()
  }
})

