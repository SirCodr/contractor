import { sql } from '@/lib/db'
import {
  fail,
  json,
  requireSameOrigin,
  requireUser,
  ApiError,
} from '@/lib/api/http'
import { googleGateway } from '@/lib/api/google'
import { templateRecord } from '@/lib/api/records'
import { inspectTemplate } from '@/lib/google/inspect-template'
import { z } from 'zod'
export async function POST(
  request: Request,
  { params }: { params: Promise<{ id: string }> },
) {
  try {
    requireSameOrigin(request)
    const owner = await requireUser()
    const { id } = await params
    if (!z.string().uuid().safeParse(id).success)
      throw new ApiError(404, 'Plantilla no encontrada.')
    const found = await sql.query(
      'SELECT * FROM forma_templates WHERE id=$1 AND owner_id=$2',
      [id, owner],
    )
    if (!found.rows.length) throw new ApiError(404, 'Plantilla no encontrada.')
    const row = found.rows[0]
    const gateway = await googleGateway()
    const inspected = inspectTemplate(
      await gateway.readDocument(row.google_file_id),
    )
    const existing = row.bindings as Record<string, unknown>
    const preserved = Object.fromEntries(
      Object.entries(existing).filter(([key]) =>
        inspected.markers.includes(key),
      ),
    )
    const result = await sql.query(
      'UPDATE forma_templates SET name=$1,revision_id=$2,markers=$3::jsonb,bindings=$4::jsonb,updated_at=now() WHERE id=$5 AND owner_id=$6 RETURNING *',
      [
        inspected.name,
        inspected.revisionId,
        JSON.stringify(inspected.markers),
        JSON.stringify(preserved),
        id,
        owner,
      ],
    )
    return json({ template: templateRecord(result.rows[0]) })
  } catch (error) {
    return fail(error)
  }
}
