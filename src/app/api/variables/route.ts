import { randomUUID } from 'node:crypto'
import { sql } from '@/lib/db'
import {
  fail,
  json,
  readJson,
  requireSameOrigin,
  requireUser,
} from '@/lib/api/http'
import { variableSchema } from '@/lib/api/schemas'
import { variableRecord } from '@/lib/api/records'
export async function GET() {
  try {
    const owner = await requireUser()
    const result = await sql.query(
      'SELECT * FROM forma_variables WHERE owner_id=$1 ORDER BY created_at',
      [owner],
    )
    return json({ variables: result.rows.map(variableRecord) })
  } catch (error) {
    return fail(error)
  }
}
export async function POST(request: Request) {
  try {
    requireSameOrigin(request)
    const owner = await requireUser()
    const data = await readJson(request, variableSchema)
    const result = await sql.query(
      'INSERT INTO forma_variables (id,owner_id,key,label,value) VALUES ($1,$2,$3,$4,$5) ON CONFLICT (owner_id,key) DO NOTHING RETURNING *',
      [randomUUID(), owner, data.key, data.label, data.value],
    )
    if (!result.rows.length)
      return json(
        { error: 'Ya existe una variable global con esa clave.' },
        409,
      )
    return json({ variable: variableRecord(result.rows[0]) }, 201)
  } catch (error) {
    return fail(error)
  }
}
