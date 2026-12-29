import { sql } from '@/lib/db'
import { getGoogleAccessToken } from '@/lib/auth/server'
import { ApiError } from '@/lib/api/http'

const native = 'application/vnd.google-apps.document'
const word =
  'application/vnd.openxmlformats-officedocument.wordprocessingml.document'

export async function resolveGoogleTemplate(
  id: string,
  owner: string,
): Promise<string> {
  const token = await getGoogleAccessToken()
  const headers = { Authorization: `Bearer ${token}` }
  const base = 'https://www.googleapis.com/drive/v3/files'
  const request = async (url: string, init: RequestInit = {}) => {
    const response = await fetch(url, {
      ...init,
      headers: { ...headers, ...init.headers },
      cache: 'no-store',
      signal: AbortSignal.timeout(60000),
    })
    if (!response.ok)
      throw new ApiError(
        502,
        `Google Drive no pudo procesar el archivo (HTTP ${response.status}).`,
      )
    return response
  }
  const meta = (await (
    await request(
      `${base}/${encodeURIComponent(id)}?fields=id,name,mimeType,parents`,
    )
  ).json()) as { name: string; mimeType: string; parents?: string[] }
  if (meta.mimeType === native) return id
  if (meta.mimeType !== word)
    throw new ApiError(400, 'Selecciona un documento Google Docs o Word .docx.')
  const connection = await sql.connect()
  try {
    await connection.query('BEGIN')
    await connection.query(
      'SELECT pg_advisory_xact_lock(hashtextextended($1, 0))',
      [owner + ':' + id],
    )
    const existing = await connection.query(
      'SELECT google_id FROM forma_word_copies WHERE owner_id=$1 AND source_id=$2',
      [owner, id],
    )
    if (existing.rows.length) {
      const copyId = existing.rows[0].google_id as string
      await request(`${base}/${encodeURIComponent(copyId)}?fields=id,trashed`)
      await connection.query('COMMIT')
      return copyId
    }
    const original = await request(
      `${base}/${encodeURIComponent(id)}?alt=media`,
    )
    const size = Number(original.headers.get('content-length') ?? 0)
    if (size > 20_000_000)
      throw new ApiError(400, 'El archivo Word supera el límite de 20 MB.')
    const bytes = await original.arrayBuffer()
    if (bytes.byteLength > 20_000_000)
      throw new ApiError(400, 'El archivo Word supera el límite de 20 MB.')
    const boundary = 'forma_' + crypto.randomUUID()
    const metadata = {
      name: meta.name.replace(/\.docx$/i, ''),
      mimeType: native,
      ...(meta.parents?.length ? { parents: meta.parents } : {}),
    }
    const body = new Blob([
      `--${boundary}\r\nContent-Type: application/json; charset=UTF-8\r\n\r\n${JSON.stringify(metadata)}\r\n--${boundary}\r\nContent-Type: ${word}\r\n\r\n`,
      bytes,
      `\r\n--${boundary}--\r\n`,
    ])
    const response = await request(
      'https://www.googleapis.com/upload/drive/v3/files?uploadType=multipart&fields=id',
      {
        method: 'POST',
        headers: { 'Content-Type': `multipart/related; boundary=${boundary}` },
        body,
      },
    )
    const result = (await response.json()) as { id?: string }
    if (!result.id)
      throw new ApiError(502, 'Google no devolvió la copia convertida.')
    await connection.query(
      'INSERT INTO forma_word_copies(owner_id,source_id,google_id) VALUES($1,$2,$3)',
      [owner, id, result.id],
    )
    await connection.query('COMMIT')
    return result.id
  } catch (error) {
    await connection.query('ROLLBACK')
    throw error
  } finally {
    connection.release()
  }
}
