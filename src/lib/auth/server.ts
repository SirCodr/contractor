import { headers } from 'next/headers'
import { getAuth, isAuthConfigured } from '@/lib/auth/config'

export async function getSession() {
  if (!isAuthConfigured()) return null
  return getAuth().api.getSession({ headers: await headers() })
}

/** Used only by server routes. Never return a refresh token to the client. */
export async function getGoogleAccessToken(): Promise<string> {
  if (!isAuthConfigured())
    throw new Error('La autenticación de Google no está configurada.')
  const requestHeaders = await headers()
  const auth = getAuth()
  const session = await auth.api.getSession({ headers: requestHeaders })
  if (!session) throw new Error('Inicia sesión con Google para continuar.')
  const accounts = await auth.api.listUserAccounts({ headers: requestHeaders })
  const account = accounts.find((item) => item.providerId === 'google')
  if (!account) throw new Error('Conecta tu cuenta de Google para continuar.')
  const token = await auth.api.getAccessToken({
    headers: requestHeaders,
    body: { accountId: account.id },
  })
  if (
    !token.accessToken ||
    !token.scopes?.includes('https://www.googleapis.com/auth/drive.file')
  ) {
    throw new Error(
      'Autoriza el acceso a los documentos seleccionados en Google Drive.',
    )
  }
  return token.accessToken
}
