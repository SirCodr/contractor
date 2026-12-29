import { sql } from '@/lib/db'
import { fail, json, requireUser } from '@/lib/api/http'
export async function GET() {
  try {
    const owner = await requireUser()
    const result = await sql.query(
      'SELECT id,template_id,template_name,created_at FROM forma_documents WHERE owner_id=$1 ORDER BY created_at DESC LIMIT 100',
      [owner],
    )
    return json({
      documents: result.rows.map((row) => ({
        id: row.id,
        templateId: row.template_id,
        templateName: row.template_name,
        createdAt: row.created_at,
      })),
    })
  } catch (error) {
    return fail(error)
  }
}
