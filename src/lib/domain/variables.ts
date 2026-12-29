import { z } from 'zod'

/** Marker identifiers are deliberately case-sensitive and portable across Google Docs. */
export const markerNameSchema = z.string().regex(/^[a-z][a-z0-9_]{0,63}$/)

export const variableBindingSchema = z
  .object({
    marker: markerNameSchema,
    scope: z.enum(['global', 'local']),
    variableId: z.string().trim().min(1),
  })
  .strict()

export type VariableBinding = z.infer<typeof variableBindingSchema>
export type VariableValues = {
  global: Record<string, string>
  local: Record<string, string>
}
export type DomainIssue = {
  code:
    | 'invalid_marker'
    | 'invalid_binding'
    | 'duplicate_binding'
    | 'missing_binding'
    | 'unused_binding'
    | 'missing_value'
    | 'unsafe_value'
  message: string
  marker?: string
}
export type MarkerOccurrence = { marker: string; start: number; end: number }
export type MarkerScan = {
  occurrences: MarkerOccurrence[]
  markers: string[]
  issues: DomainIssue[]
}
export type PreparationResult =
  | {
      ok: true
      substitutions: Array<{
        marker: string
        value: string
        scope: 'global' | 'local'
        variableId: string
      }>
    }
  | { ok: false; issues: DomainIssue[] }

/**
 * Extract placeholders, including repetitions. Offsets use JS UTF-16 indices.
 * Unclosed, nested, empty and otherwise invalid double-braced tokens are errors.
 */
export function scanMarkers(text: string): MarkerScan {
  const occurrences: MarkerOccurrence[] = []
  const issues: DomainIssue[] = []
  let cursor = 0
  while (cursor < text.length) {
    const open = text.indexOf('{{', cursor)
    const strayClose = text.indexOf('}}', cursor)
    if (strayClose !== -1 && (open === -1 || strayClose < open)) {
      issues.push({
        code: 'invalid_marker',
        message: 'Se encontró un cierre de variable sin apertura.',
      })
      cursor = strayClose + 2
      continue
    }
    if (open === -1) break
    const close = text.indexOf('}}', open + 2)
    const nested = text.indexOf('{{', open + 2)
    if (close === -1 || (nested !== -1 && nested < close)) {
      issues.push({
        code: 'invalid_marker',
        message: 'Se encontró una variable incompleta o anidada.',
      })
      cursor =
        nested !== -1 && (close === -1 || nested < close) ? nested : text.length
      continue
    }
    const marker = text.slice(open + 2, close)
    if (!markerNameSchema.safeParse(marker).success) {
      issues.push({
        code: 'invalid_marker',
        message: `El marcador {{${marker}}} no tiene un nombre válido.`,
        marker,
      })
    } else {
      occurrences.push({ marker, start: open, end: close + 2 })
    }
    cursor = close + 2
  }
  return {
    occurrences,
    markers: [...new Set(occurrences.map((item) => item.marker))],
    issues,
  }
}

/**
 * Resolve only explicitly scoped bindings; do not silently prefer global or local.
 * Values are rejected when they contain marker delimiters: sequential remote
 * substitutions otherwise risk replacing markers introduced by earlier values.
 * This prepares data; it never edits a template or talks to Google.
 */
export function prepareSubstitutions(
  text: string,
  bindings: readonly VariableBinding[],
  values: VariableValues,
): PreparationResult {
  const scan = scanMarkers(text)
  const issues = [...scan.issues]
  const byMarker = new Map<string, VariableBinding>()
  for (const raw of bindings) {
    const parsed = variableBindingSchema.safeParse(raw)
    if (!parsed.success) {
      issues.push({
        code: 'invalid_binding',
        message: 'Una vinculación de variable no es válida.',
      })
      continue
    }
    const binding = parsed.data
    if (byMarker.has(binding.marker)) {
      issues.push({
        code: 'duplicate_binding',
        marker: binding.marker,
        message: `El marcador {{${binding.marker}}} tiene más de una vinculación.`,
      })
      continue
    }
    byMarker.set(binding.marker, binding)
  }
  const present = new Set(scan.markers)
  for (const marker of byMarker.keys()) {
    if (!present.has(marker))
      issues.push({
        code: 'unused_binding',
        marker,
        message: `El marcador {{${marker}}} ya no aparece en la plantilla.`,
      })
  }
  const substitutions: Array<{
    marker: string
    value: string
    scope: 'global' | 'local'
    variableId: string
  }> = []
  for (const marker of scan.markers) {
    const binding = byMarker.get(marker)
    if (!binding) {
      issues.push({
        code: 'missing_binding',
        marker,
        message: `Falta vincular {{${marker}}}.`,
      })
      continue
    }
    // Own properties only: inherited keys are not saved variable values.
    const group = values[binding.scope]
    const value = Object.hasOwn(group, binding.variableId)
      ? group[binding.variableId]
      : undefined
    if (typeof value !== 'string' || value.trim().length === 0) {
      issues.push({
        code: 'missing_value',
        marker,
        message: `Falta el valor de {{${marker}}}.`,
      })
      continue
    }
    if (value.includes('{{') || value.includes('}}')) {
      issues.push({
        code: 'unsafe_value',
        marker,
        message: `El valor de {{${marker}}} contiene delimitadores de variable.`,
      })
      continue
    }
    substitutions.push({
      marker,
      value,
      scope: binding.scope,
      variableId: binding.variableId,
    })
  }
  return issues.length ? { ok: false, issues } : { ok: true, substitutions }
}
