import { NextResponse } from 'next/server'
import { z } from 'zod'
import { GenerationError } from '@/lib/google/generate-pdf'
import { getSession } from '@/lib/auth/server'

export class ApiError extends Error {
  constructor(
    readonly status: number,
    message: string,
  ) {
    super(message)
  }
}

export async function requireUser() {
  const session = await getSession()
  if (!session?.user?.id)
    throw new ApiError(401, 'Inicia sesión para continuar.')
  return session.user.id
}

export function requireSameOrigin(request: Request) {
  const origin = request.headers.get('origin')
  if (!origin || origin !== new URL(request.url).origin)
    throw new ApiError(403, 'La solicitud no proviene de este sitio.')
}

export async function readJson<T>(
  request: Request,
  schema: z.ZodType<T>,
): Promise<T> {
  if (
    !request.headers
      .get('content-type')
      ?.toLowerCase()
      .startsWith('application/json')
  )
    throw new ApiError(415, 'Se esperaba una solicitud JSON.')
  const length = Number(request.headers.get('content-length') ?? 0)
  if (length > 100_000)
    throw new ApiError(413, 'La solicitud es demasiado grande.')
  if (!request.body) throw new ApiError(400, 'No se pudo leer la solicitud.')
  const reader = request.body.getReader()
  const chunks: Uint8Array[] = []
  let total = 0
  for (;;) {
    const { done, value } = await reader.read()
    if (done) break
    total += value.byteLength
    if (total > 100_000) {
      await reader.cancel()
      throw new ApiError(413, 'La solicitud es demasiado grande.')
    }
    chunks.push(value)
  }
  const bytes = new Uint8Array(total)
  let offset = 0
  for (const chunk of chunks) {
    bytes.set(chunk, offset)
    offset += chunk.length
  }
  let body: unknown
  try {
    body = JSON.parse(new TextDecoder().decode(bytes))
  } catch {
    throw new ApiError(400, 'No se pudo leer la solicitud.')
  }
  const parsed = schema.safeParse(body)
  if (!parsed.success)
    throw new ApiError(400, 'Revisa los datos enviados e inténtalo de nuevo.')
  return parsed.data
}

export function fail(error: unknown) {
  if (error instanceof ApiError)
    return NextResponse.json(
      { error: error.message },
      { status: error.status, headers: { 'Cache-Control': 'no-store' } },
    )
  if (error instanceof GenerationError)
    return NextResponse.json(
      {
        error: error.message,
        code: error.code,
        ...(error.temporaryCopyId
          ? { cleanupPending: true, cleanupDocumentId: error.temporaryCopyId }
          : {}),
      },
      {
        status: error.code === 'TEMPLATE_CHANGED' ? 409 : 400,
        headers: { 'Cache-Control': 'no-store' },
      },
    )
  return NextResponse.json(
    {
      error:
        'No fue posible completar la operación. Revisa tu conexión y vuelve a intentarlo.',
    },
    { status: 500, headers: { 'Cache-Control': 'no-store' } },
  )
}

export function json<T>(data: T, status = 200) {
  return NextResponse.json(data, {
    status,
    headers: { 'Cache-Control': 'no-store' },
  })
}
