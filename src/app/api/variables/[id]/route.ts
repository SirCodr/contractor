import { sql } from '@/lib/db'
import {
  fail,
  json,
  readJson,
  requireSameOrigin,
  requireUser,
  ApiError,
} from '@/lib/api/http'
import { updateVariableSchema } from '@/lib/api/schemas'
import { variableRecord } from '@/lib/api/records'
import { z } from 'zod'
export async function PATCH(
  request: Request,
  { params }: { params: Promise<{ id: string }> },
) {
  try {
    requireSameOrigin(request)
    const owner = await requireUser()
    const { id } = await params
    if (!z.string().uuid().safeParse(id).success)
      throw new ApiError(404, 'Variable no encontrada.')
    const data = await readJson(request, updateVariableSchema)
    const result = await sql.query(
      'UPDATE forma_variables SET label=COALESCE($1,label),value=COALESCE($2,value),updated_at=now() WHERE id=$3 AND owner_id=$4 RETURNING *',
      [data.label ?? null, data.value ?? null, id, owner],
    )
    if (!result.rows.length) throw new ApiError(404, 'Variable no encontrada.')
    return json({ variable: variableRecord(result.rows[0]) })
  } catch (error) {
    return fail(error)
  }
}
