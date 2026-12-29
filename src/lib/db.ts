import { Pool } from 'pg'

// Only imported by server-side code. Queries must always include the authenticated owner.
export const sql = new Pool({
  connectionString: process.env.DATABASE_URL,
  max: 5,
  idleTimeoutMillis: 20_000,
  connectionTimeoutMillis: 10_000,
})
