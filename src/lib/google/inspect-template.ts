import { GenerationError, findMarkers } from './generate-pdf.ts'

const ID_PATTERN = /^[A-Za-z0-9_-]{10,256}$/

/** Accept only an ID or an HTTPS link to a Google Docs document. */
export function parseDocumentId(input: string): string {
  const trimmed = input.trim()
  if (ID_PATTERN.test(trimmed)) return trimmed
  let url: URL
  try {
    url = new URL(trimmed)
  } catch {
    throw new GenerationError(
      'INVALID_TEMPLATE_ID',
      'Introduce un enlace válido de Google Docs.',
    )
  }
  if (
    url.protocol !== 'https:' ||
    url.hostname !== 'docs.google.com' ||
    url.username ||
    url.password
  ) {
    throw new GenerationError(
      'INVALID_TEMPLATE_ID',
      'Introduce un enlace válido de Google Docs.',
    )
  }
  const match = /^\/document\/d\/([A-Za-z0-9_-]{10,256})(?:\/|$)/.exec(
    url.pathname,
  )
  if (!match)
    throw new GenerationError(
      'INVALID_TEMPLATE_ID',
      'Introduce un enlace válido de Google Docs.',
    )
  return match[1]
}

export interface InspectedTemplate {
  name: string
  revisionId: string
  markers: string[]
}

/** Check the editable revision and text markers from a server-side Docs API read. */
export function inspectTemplate(document: unknown): InspectedTemplate {
  if (!document || typeof document !== 'object' || Array.isArray(document)) {
    throw new GenerationError(
      'INVALID_DOCUMENT',
      'No se pudo leer la plantilla.',
    )
  }
  const record = document as Record<string, unknown>
  if (typeof record.revisionId !== 'string' || !record.revisionId) {
    throw new GenerationError(
      'INVALID_DOCUMENT',
      'La plantilla debe permitir edición para verificar su versión.',
    )
  }
  return {
    name:
      typeof record.title === 'string' && record.title.trim()
        ? record.title.trim()
        : 'Documento sin título',
    revisionId: record.revisionId,
    markers: [...findMarkers(document).keys()],
  }
}
