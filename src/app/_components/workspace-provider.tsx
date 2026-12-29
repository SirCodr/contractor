'use client'
import { Suspense, useState, type ReactNode } from 'react'
import { QueryClient, QueryClientProvider } from '@tanstack/react-query'
import { Workspace } from './workspace'

export function WorkspaceProvider() {
  const [client] = useState(() => new QueryClient())
  return (
    <QueryClientProvider client={client}>
      <Suspense fallback={<p>Cargando…</p>}>
        <Workspace />
      </Suspense>
    </QueryClientProvider>
  )
}
