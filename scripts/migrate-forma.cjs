/* eslint-disable @typescript-eslint/no-require-imports -- CommonJS migration script */
const { loadEnvConfig } = require('@next/env')
const { Pool } = require('pg')
const { readFile } = require('node:fs/promises')
const path = require('node:path')

loadEnvConfig(process.cwd())
if (!process.env.DATABASE_URL) {
  console.error('DATABASE_URL no está configurada.')
  process.exit(1)
}
const pool = new Pool({ connectionString: process.env.DATABASE_URL })
;(async () => {
  try {
    for (const file of ['001_forma.sql', '002_cleanup.sql', '003_word.sql']) {
      const migration = await readFile(
        path.join(process.cwd(), 'migrations', file),
        'utf8',
      )
      await pool.query(migration)
    }
    console.log('Migraciones de dominio aplicadas correctamente.')
  } finally {
    await pool.end()
  }
})().catch((error) => {
  console.error('No se pudo aplicar la migración de dominio:', error.message)
  process.exitCode = 1
})


