// Run only against the project's dedicated, direct (non-pooled) Neon database.
import { betterAuth } from 'better-auth'
import { getMigrations } from 'better-auth/db/migration'
import pg from 'pg'

const url = process.env.DATABASE_URL_UNPOOLED
if (!url) throw new Error('DATABASE_URL_UNPOOLED is required')
if (new URL(url).hostname.includes('-pooler'))
  throw new Error('Use the direct Neon endpoint for migrations')
const pool = new pg.Pool({ connectionString: url })
try {
  const auth = betterAuth({
    database: pool,
    secret: process.env.BETTER_AUTH_SECRET,
  })
  const migration = await getMigrations(auth.options)
  console.log(
    `Auth: ${migration.toBeCreated.length} tables to create, ${migration.toBeAdded.length} tables to alter`,
  )
  await migration.runMigrations()
  console.log('Auth migration completed')
} finally {
  await pool.end()
}
