import { ApiError } from './http'
import { getGoogleAccessToken } from '@/lib/auth/server'
import { createGoogleGateway } from '@/lib/google/gateway'

export async function googleGateway() {
  try {
    return createGoogleGateway(await getGoogleAccessToken())
  } catch {
    throw new ApiError(
      403,
      'Conecta Google Drive y permite el acceso a archivos para continuar.',
    )
  }
}
