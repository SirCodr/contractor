import { getGoogleAccessToken } from '@/lib/auth/server'
import { fail, json, requireUser, ApiError } from '@/lib/api/http'
export async function GET(request: Request) {
  try {
    await requireUser()
    const fetchSite = request.headers.get('sec-fetch-site')
    const origin = request.headers.get('origin')
    if (
      (fetchSite && fetchSite !== 'same-origin' && fetchSite !== 'none') ||
      (origin && origin !== new URL(request.url).origin)
    )
      throw new ApiError(403, 'La solicitud no proviene de este sitio.')
    const apiKey = process.env.GOOGLE_PICKER_API_KEY
    const appId = process.env.GOOGLE_CLOUD_PROJECT_NUMBER
    if (!apiKey || !appId)
      throw new ApiError(503, 'Falta configurar Google Picker en el servidor.')
    let accessToken: string
    try {
      accessToken = await getGoogleAccessToken()
    } catch {
      throw new ApiError(
        403,
        'Conecta Google Drive y autoriza el acceso a los archivos seleccionados.',
      )
    }
    return json({ accessToken, apiKey, appId })
  } catch (error) {
    return fail(error)
  }
}
