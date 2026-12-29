import type { QueryResultRow } from 'pg'

export function templateRecord(row: QueryResultRow) {
  return {
    id: row.id,
    name: row.name,
    documentId: row.google_file_id,
    revisionId: row.revision_id,
    markers: row.markers,
    bindings: row.bindings,
    createdAt: row.created_at,
    updatedAt: row.updated_at,
  }
}
export function variableRecord(row: QueryResultRow) {
  return {
    id: row.id,
    key: row.key,
    label: row.label,
    value: row.value,
    createdAt: row.created_at,
    updatedAt: row.updated_at,
  }
}
