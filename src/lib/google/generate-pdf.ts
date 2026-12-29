/** A narrow interface so document generation can be tested without Google credentials. */
export interface GoogleDocumentsGateway {
  copyDocument(templateId: string): Promise<string>
  readDocument(documentId: string): Promise<unknown>
  replaceText(
    documentId: string,
    replacements: readonly Replacement[],
  ): Promise<readonly number[]>
  exportPdf(documentId: string): Promise<Uint8Array>
  deleteCopy(documentId: string): Promise<void>
}

export interface Replacement {
  readonly marker: string
  readonly value: string
}
export type GenerationErrorCode =
  | 'INVALID_TEMPLATE_ID'
  | 'INVALID_DOCUMENT'
  | 'INVALID_MARKER'
  | 'SPLIT_MARKER'
  | 'MISSING_VALUE'
  | 'UNEXPECTED_VALUE'
  | 'UNSAFE_VALUE'
  | 'REPLACEMENT_MISMATCH'
  | 'UNRESOLVED_MARKER'
  | 'EMPTY_PDF'
  | 'GOOGLE_REQUEST_FAILED'
  | 'TEMPLATE_CHANGED'

export class GenerationError extends Error {
  readonly code: GenerationErrorCode
  /** A temporary copy may need manual cleanup when this is set. Never log its content. */
  temporaryCopyId?: string
  constructor(code: GenerationErrorCode, message: string) {
    super(message)
    this.name = 'GenerationError'
    this.code = code
  }
}

const MARKER = /\{\{([a-z][a-z0-9_]{0,63})\}\}/g
const FILE_ID = /^[A-Za-z0-9_-]{1,256}$/
type RecordValue = Record<string, unknown>
const isRecord = (value: unknown): value is RecordValue =>
  !!value && typeof value === 'object' && !Array.isArray(value)

/**
 * Only contiguous, plain-text markers within a single textRun are supported.
 * Recursively traverses Docs tabs, table cells, headers, footers and footnotes.
 * A marker crossing formatting runs is rejected rather than silently omitted.
 */
export function findMarkers(document: unknown): Map<string, number> {
  if (!isRecord(document))
    throw new GenerationError(
      'INVALID_DOCUMENT',
      'El documento no tiene una estructura válida.',
    )
  const counts = new Map<string, number>()
  let paragraphs = 0
  function inspectGroup(runs: string[]) {
    const joined = runs.join('')
    let match: RegExpExecArray | null
    MARKER.lastIndex = 0
    while ((match = MARKER.exec(joined)) !== null) {
      // Match the domain parser: an extra opening brace makes this invalid.
      if (match.index > 0 && joined[match.index - 1] === '{')
        throw new GenerationError(
          'INVALID_MARKER',
          'El documento contiene un marcador incompleto o no admitido.',
        )
      let offset = 0
      const contained = runs.some((run) => {
        const start = offset
        offset += run.length
        return (
          match!.index >= start && match!.index + match![0].length <= offset
        )
      })
      if (!contained)
        throw new GenerationError(
          'SPLIT_MARKER',
          'Una variable está dividida por cambios de formato. Vuelve a escribirla con un solo formato.',
        )
      counts.set(match[1], (counts.get(match[1]) ?? 0) + 1)
    }
    const remainder = joined.replace(MARKER, '')
    if (remainder.includes('{{') || remainder.includes('}}'))
      throw new GenerationError(
        'INVALID_MARKER',
        'El documento contiene un marcador incompleto o no admitido.',
      )
  }
  function walk(node: unknown): void {
    if (Array.isArray(node)) {
      node.forEach(walk)
      return
    }
    if (!isRecord(node)) return
    if (isRecord(node.paragraph)) {
      paragraphs++
      const elements = node.paragraph.elements
      if (!Array.isArray(elements))
        throw new GenerationError(
          'INVALID_DOCUMENT',
          'No fue posible revisar un párrafo del documento.',
        )
      let runs: string[] = []
      const flush = () => {
        if (runs.length) inspectGroup(runs)
        runs = []
      }
      for (const element of elements) {
        if (
          isRecord(element) &&
          isRecord(element.textRun) &&
          typeof element.textRun.content === 'string'
        )
          runs.push(element.textRun.content)
        else flush()
      }
      flush()
      // Paragraph elements have already been inspected; do not visit them a second time.
      for (const [key, value] of Object.entries(node))
        if (key !== 'paragraph') walk(value)
      return
    }
    for (const value of Object.values(node)) walk(value)
  }
  // With includeTabsContent, tabs are authoritative; avoid duplicate legacy body fields.
  if (Array.isArray(document.tabs) && document.tabs.length) {
    walk(document.tabs)
    // Footnotes may be returned outside tabs depending on API representation.
    if (document.footnotes) walk(document.footnotes)
  } else {
    walk(document)
  }
  if (paragraphs === 0)
    throw new GenerationError(
      'INVALID_DOCUMENT',
      'No se encontró contenido legible en el documento.',
    )
  return counts
}

export interface GeneratePdfResult {
  pdf: Uint8Array
  cleanup: 'deleted' | 'failed'
  temporaryCopyId?: string
}

/**
 * Never writes to the template. The caller must authenticate and authorize
 * templateId first. No reviewed template revision is compared and the copy is
 * not locked during export: concurrent edits can change document terms without
 * changing markers. A production flow must compare revisions and present the
 * generated PDF for review. Text in drawings, images, and other non-text
 * objects is not inspected for markers.
 */
export async function generatePdf(
  gateway: GoogleDocumentsGateway,
  templateId: string,
  values: Readonly<Record<string, string>>,
  expectedRevision?: string,
): Promise<GeneratePdfResult> {
  if (!FILE_ID.test(templateId))
    throw new GenerationError(
      'INVALID_TEMPLATE_ID',
      'El identificador del documento no es válido.',
    )
  let copyId: string | undefined
  let result: Uint8Array | undefined
  let failure: GenerationError | undefined
  let cleanup: 'deleted' | 'failed' = 'deleted'
  try {
    const verifyRevision = async () => {
      if (!expectedRevision) return
      const original = await gateway.readDocument(templateId)
      if (!isRecord(original) || original.revisionId !== expectedRevision)
        throw new GenerationError(
          'TEMPLATE_CHANGED',
          'La plantilla cambió en Google Docs. Actualízala y revisa sus variables.',
        )
    }
    await verifyRevision()
    copyId = await gateway.copyDocument(templateId)
    if (!FILE_ID.test(copyId) || copyId === templateId) {
      copyId = undefined
      throw new GenerationError(
        'INVALID_DOCUMENT',
        'No se pudo crear una copia independiente.',
      )
    }
    await verifyRevision()
    const markers = findMarkers(await gateway.readDocument(copyId))
    for (const name of markers.keys()) {
      if (
        !Object.hasOwn(values, name) ||
        typeof values[name] !== 'string' ||
        !values[name].trim()
      )
        throw new GenerationError(
          'MISSING_VALUE',
          `Falta un valor para ${name}.`,
        )
      if (values[name].includes('{{') || values[name].includes('}}'))
        throw new GenerationError(
          'UNSAFE_VALUE',
          `El valor de ${name} contiene un marcador no permitido.`,
        )
    }
    for (const name of Object.keys(values))
      if (!markers.has(name))
        throw new GenerationError(
          'UNEXPECTED_VALUE',
          `La plantilla ya no contiene ${name}.`,
        )
    const replacements = [...markers.keys()].map((name) => ({
      marker: `{{${name}}}`,
      value: values[name],
    }))
    if (replacements.length) {
      const changed = await gateway.replaceText(copyId, replacements)
      if (
        changed.length !== replacements.length ||
        changed.some(
          (count, i) => count !== markers.get([...markers.keys()][i]),
        )
      )
        throw new GenerationError(
          'REPLACEMENT_MISMATCH',
          'La plantilla cambió o no se reemplazaron todas las variables.',
        )
    }
    if (findMarkers(await gateway.readDocument(copyId)).size)
      throw new GenerationError(
        'UNRESOLVED_MARKER',
        'Quedaron variables sin resolver en el documento.',
      )
    result = await gateway.exportPdf(copyId)
    if (!result.length)
      throw new GenerationError('EMPTY_PDF', 'Google devolvió un PDF vacío.')
  } catch (error) {
    failure =
      error instanceof GenerationError
        ? error
        : new GenerationError(
            'GOOGLE_REQUEST_FAILED',
            'No fue posible generar el documento con Google.',
          )
  } finally {
    if (copyId) {
      try {
        await gateway.deleteCopy(copyId)
      } catch {
        cleanup = 'failed'
      }
    }
  }
  if (failure) {
    if (cleanup === 'failed') failure.temporaryCopyId = copyId
    throw failure
  }
  return {
    pdf: result!,
    cleanup,
    ...(cleanup === 'failed' ? { temporaryCopyId: copyId } : {}),
  }
}
