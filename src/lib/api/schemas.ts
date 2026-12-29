import { z } from 'zod'

export const marker = z.string().regex(/^[a-z][a-z0-9_]{0,63}$/)
export const binding = z.discriminatedUnion('scope', [
  z
    .object({ scope: z.literal('global'), variableId: z.string().uuid() })
    .strict(),
  z
    .object({ scope: z.literal('local'), value: z.string().max(10_000) })
    .strict(),
])
export const bindingsSchema = z.record(marker, binding)
export const createTemplateSchema = z
  .object({ documentId: z.string().min(1).max(1024) })
  .strict()
export const updateTemplateSchema = z
  .object({ bindings: bindingsSchema })
  .strict()
export const variableSchema = z
  .object({
    key: marker,
    label: z.string().trim().min(1).max(100),
    value: z.string().max(10_000),
  })
  .strict()
export const updateVariableSchema = z
  .object({
    label: z.string().trim().min(1).max(100).optional(),
    value: z.string().max(10_000).optional(),
  })
  .strict()
  .refine((v) => Object.keys(v).length > 0)
export const generateSchema = z
  .object({ values: z.record(marker, z.string().max(10_000)) })
  .strict()
