import { randomUUID } from 'node:crypto'
import { sql } from '@/lib/db'
import {
  fail,
  readJson,
  requireSameOrigin,
  requireUser,
  ApiError,
} from '@/lib/api/http'
import { googleGateway } from '@/lib/api/google'
import { bindingsSchema, generateSchema } from '@/lib/api/schemas'
import { generatePdf, GenerationError } from '@/lib/google/generate-pdf'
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
    const body = await readJson(request, generateSchema)
    const found = await sql.query(
      'SELECT * FROM forma_templates WHERE id=$1 AND owner_id=$2',
      [id, owner],
    )
    if (!found.rows.length) throw new ApiError(404, 'Plantilla no encontrada.')
    const row = found.rows[0]
    const bindings = bindingsSchema.parse(row.bindings)
    const markers = z.array(z.string()).parse(row.markers)
    if (markers.some((key) => !bindings[key]))
      throw new ApiError(
        400,
        'Configura todas las variables antes de generar el documento.',
      )
    const globalIds = Object.values(bindings).flatMap((b) =>
      b.scope === 'global' ? [b.variableId] : [],
    )
    if (globalIds.length) {
      const result = await sql.query(
        'SELECT id FROM forma_variables WHERE owner_id=$1 AND id=ANY($2::uuid[])',
        [owner, globalIds],
      )
      if (result.rows.length !== new Set(globalIds).size)
        throw new ApiError(400, 'Una variable global ya no está disponible.')
    }
    const gateway = await googleGateway()
    async function rememberCleanup(copyId: string) {
      try {
        await sql.query(
          'INSERT INTO forma_cleanup_jobs(id,owner_id,google_file_id) VALUES($1,$2,$3)',
          [randomUUID(), owner, copyId],
        )
      } catch {
        // The authenticated caller is also given the copy ID for manual cleanup.
      }
    }
    let result
    try {
      result = await generatePdf(
        gateway,
        row.google_file_id,
        body.values,
        row.revision_id,
      )
    } catch (error) {
      if (error instanceof GenerationError && error.temporaryCopyId)
        await rememberCleanup(error.temporaryCopyId)
      throw error
    }
    if (result.temporaryCopyId) await rememberCleanup(result.temporaryCopyId)
    let historySaved = true
    try {
      await sql.query(
        'INSERT INTO forma_documents(id,owner_id,template_id,template_name) VALUES($1,$2,$3,$4)',
        [randomUUID(), owner, id, row.name],
      )
    } catch {
      historySaved = false
    }
    const bytes = new Uint8Array(result.pdf)
    return new Response(bytes, {
      status: 200,
      headers: {
        'Content-Type': 'application/pdf',
        'Content-Disposition': 'attachment; filename="documento.pdf"',
        'Cache-Control': 'no-store',
        'X-Forma-History-Saved': String(historySaved),
        'X-Forma-Cleanup': result.cleanup,
        ...(result.temporaryCopyId
          ? { 'X-Forma-Cleanup-Id': result.temporaryCopyId }
          : {}),
      },
    })
  } catch (error) {
    return fail(error)
  }
}
