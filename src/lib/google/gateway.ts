import {
  GenerationError,
  type GoogleDocumentsGateway,
  type Replacement,
} from './generate-pdf'

/**
 * Server-side only. Pass a short-lived access token obtained from the user's real
 * Google authorization; do not expose this gateway or token to browser code.
 * It performs no authentication or storage of tokens by itself.
 */
export function createGoogleGateway(
  accessToken: string,
  fetcher: typeof fetch = fetch,
): GoogleDocumentsGateway {
  if (typeof window !== 'undefined')
    throw new Error('Google gateway is server-side only')
  if (!accessToken || /[\r\n]/.test(accessToken))
    throw new Error('A valid Google access token is required')

  async function request(
    url: string,
    init: RequestInit = {},
  ): Promise<Response> {
    const headers = new Headers(init.headers)
    headers.set('Authorization', `Bearer ${accessToken}`)
    const response = await fetcher(url, {
      ...init,
      headers,
      cache: 'no-store',
      signal: AbortSignal.timeout(30_000),
    })
    // Do not return response bodies: they may contain sensitive document data.
    if (!response.ok)
      throw new GenerationError(
        'GOOGLE_REQUEST_FAILED',
        `Google no pudo completar la operación (HTTP ${response.status}).`,
      )
    return response
  }
  const jsonHeaders = { 'Content-Type': 'application/json' }
  return {
    async copyDocument(templateId) {
      const response = await request(
        `https://www.googleapis.com/drive/v3/files/${encodeURIComponent(templateId)}/copy?fields=id`,
        {
          method: 'POST',
          headers: jsonHeaders,
          body: JSON.stringify({ name: 'Copia temporal para generar PDF' }),
        },
      )
      const data: unknown = await response.json()
      if (
        !data ||
        typeof data !== 'object' ||
        !('id' in data) ||
        typeof data.id !== 'string'
      )
        throw new GenerationError(
          'INVALID_DOCUMENT',
          'Google no devolvió el identificador de la copia.',
        )
      return data.id
    },
    async readDocument(documentId) {
      const response = await request(
        `https://docs.googleapis.com/v1/documents/${encodeURIComponent(documentId)}?includeTabsContent=true`,
      )
      return response.json()
    },
    async replaceText(documentId, replacements: readonly Replacement[]) {
      const response = await request(
        `https://docs.googleapis.com/v1/documents/${encodeURIComponent(documentId)}:batchUpdate`,
        {
          method: 'POST',
          headers: jsonHeaders,
          body: JSON.stringify({
            requests: replacements.map(({ marker, value }) => ({
              replaceAllText: {
                containsText: { text: marker, matchCase: true },
                replaceText: value,
              },
            })),
          }),
        },
      )
      const data: unknown = await response.json()
      if (
        !data ||
        typeof data !== 'object' ||
        !('replies' in data) ||
        !Array.isArray(data.replies)
      )
        throw new GenerationError(
          'REPLACEMENT_MISMATCH',
          'Google no confirmó los reemplazos.',
        )
      return data.replies.map((reply: unknown) => {
        if (!reply || typeof reply !== 'object' || !('replaceAllText' in reply))
          return -1
        const replace = reply.replaceAllText
        if (
          !replace ||
          typeof replace !== 'object' ||
          !('occurrencesChanged' in replace) ||
          typeof replace.occurrencesChanged !== 'number'
        )
          return -1
        return replace.occurrencesChanged
      })
    },
    async exportPdf(documentId) {
      const response = await request(
        `https://www.googleapis.com/drive/v3/files/${encodeURIComponent(documentId)}/export?mimeType=application%2Fpdf`,
      )
      const bytes = new Uint8Array(await response.arrayBuffer())
      if (
        bytes.length < 5 ||
        String.fromCharCode(...bytes.slice(0, 5)) !== '%PDF-'
      )
        throw new GenerationError(
          'INVALID_DOCUMENT',
          'Google no devolvió un PDF válido.',
        )
      return bytes
    },
    async deleteCopy(documentId) {
      await request(
        `https://www.googleapis.com/drive/v3/files/${encodeURIComponent(documentId)}`,
        { method: 'DELETE' },
      )
    },
  }
}
