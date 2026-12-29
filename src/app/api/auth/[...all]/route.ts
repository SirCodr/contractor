import { NextRequest, NextResponse } from 'next/server'
import { getAuth, isAuthConfigured } from '@/lib/auth/config'

// Better Auth exposes token endpoints for browser clients by default. Provider
// credentials are server-only except for our dedicated, no-store Picker endpoint.
const blocked = new Set(['/get-access-token', '/refresh-token'])

async function handle(request: NextRequest) {
  const path = decodeURIComponent(request.nextUrl.pathname)
    .replace(/^\/api\/auth/, '')
    .replace(/\/+$/, '')
  if (blocked.has(path))
    return NextResponse.json({ error: 'No disponible' }, { status: 404 })
  if (!isAuthConfigured()) {
    return NextResponse.json(
      { error: 'Autenticación no configurada' },
      { status: 503 },
    )
  }
  return getAuth().handler(request)
}

export const GET = handle
export const POST = handle
