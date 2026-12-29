import { sql } from '@/lib/db'
import {
  fail,
  json,
  readJson,
  requireSameOrigin,
  requireUser,
  ApiError,
} from '@/lib/api/http'
import { googleGateway } from '@/lib/api/google'
import { updateTemplateSchema } from '@/lib/api/schemas'
import { templateRecord } from '@/lib/api/records'
import { inspectTemplate } from '@/lib/google/inspect-template'
import { z } from 'zod'

async function owned(id: string, owner: string) {
  if (!z.string().uuid().safeParse(id).success)
    throw new ApiError(404, 'Plantilla no encontrada.')
  const result = await sql.query(
    'SELECT * FROM forma_templates WHERE id=$1 AND owner_id=$2',
    [id, owner],
  )
  if (!result.rows.length) throw new ApiError(404, 'Plantilla no encontrada.')
  return result.rows[0]
}
export async function GET(
  _request: Request,
  { params }: { params: Promise<{ id: string }> },
) {
  try {
    const owner = await requireUser()
    const { id } = await params
    const row = await owned(id, owner)
    const gateway = await googleGateway()
    const inspected = inspectTemplate(
      await gateway.readDocument(row.google_file_id),
    )
    return json({
      template: templateRecord(row),
      changed: inspected.revisionId !== row.revision_id,
      currentMarkers: inspected.markers,
    })
  } catch (error) {
    return fail(error)
  }
}
export async function PATCH(
  request: Request,
  { params }: { params: Promise<{ id: string }> },
) {
  try {
    requireSameOrigin(request)
    const owner = await requireUser()
    const { id } = await params
    const data = await readJson(request, updateTemplateSchema)
    const row = await owned(id, owner)
    const keys = Object.keys(data.bindings)
    if (keys.some((k) => !row.markers.includes(k)))
      throw new ApiError(400, 'Hay variables que no pertenecen a la plantilla.')
    const globalIds = Object.values(data.bindings).flatMap((b) =>
      b.scope === 'global' ? [b.variableId] : [],
    )
    if (globalIds.length) {
      const result = await sql.query(
        'SELECT id FROM forma_variables WHERE owner_id=$1 AND id = ANY($2::uuid[])',
        [owner, globalIds],
      )
      if (result.rows.length !== new Set(globalIds).size)
        throw new ApiError(400, 'Una variable global no está disponible.')
    }
    const result = await sql.query(
      'UPDATE forma_templates SET bindings=$1::jsonb,updated_at=now() WHERE id=$2 AND owner_id=$3 RETURNING *',
      [JSON.stringify(data.bindings), id, owner],
    )
    return json({ template: templateRecord(result.rows[0]) })
  } catch (error) {
    return fail(error)
  }
}

export async function DELETE(
  request: Request,
  { params }: { params: Promise<{ id: string }> },
) {
  try {
    requireSameOrigin(request)
    const owner = await requireUser()
    const { id } = await params
    await owned(id, owner)
    await sql.query('DELETE FROM forma_templates WHERE id=$1 AND owner_id=$2', [
      id,
      owner,
    ])
    return json({ disconnected: true })
  } catch (error) {
    return fail(error)
  }
}
