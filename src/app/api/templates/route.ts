import { resolveGoogleTemplate } from '@/lib/google/resolve-template'
import { randomUUID } from 'node:crypto'
import { sql } from '@/lib/db'
import {
  fail,
  json,
  readJson,
  requireSameOrigin,
  requireUser,
} from '@/lib/api/http'
import { googleGateway } from '@/lib/api/google'
import { createTemplateSchema } from '@/lib/api/schemas'
import { templateRecord } from '@/lib/api/records'
import { inspectTemplate, parseDocumentId } from '@/lib/google/inspect-template'

export async function GET() {
  try {
    const owner = await requireUser()
    const result = await sql.query(
      'SELECT * FROM forma_templates WHERE owner_id=$1 ORDER BY updated_at DESC',
      [owner],
    )
    return json({ templates: result.rows.map(templateRecord) })
  } catch (error) {
    return fail(error)
  }
}
export async function POST(request: Request) {
  try {
    requireSameOrigin(request)
    const owner = await requireUser()
    const body = await readJson(request, createTemplateSchema)
    const sourceId = parseDocumentId(body.documentId)
    const id = await resolveGoogleTemplate(sourceId, owner)
    const gateway = await googleGateway()
    const inspected = inspectTemplate(await gateway.readDocument(id))
    const result = await sql.query(
      `INSERT INTO forma_templates (id,owner_id,google_file_id,name,revision_id,markers)
   VALUES($1,$2,$3,$4,$5,$6::jsonb)
   ON CONFLICT (owner_id,google_file_id) DO NOTHING RETURNING *`,
      [
        randomUUID(),
        owner,
        id,
        inspected.name,
        inspected.revisionId,
        JSON.stringify(inspected.markers),
      ],
    )
    if (!result.rows.length) {
      const existing = await sql.query(
        'SELECT * FROM forma_templates WHERE owner_id=$1 AND google_file_id=$2',
        [owner, id],
      )
      return json({ template: templateRecord(existing.rows[0]) })
    }
    return json({ template: templateRecord(result.rows[0]) }, 201)
  } catch (error) {
    return fail(error)
  }
}
