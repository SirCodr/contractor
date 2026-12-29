'use client'

import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import { useEffect, useRef, useState, type FormEvent } from 'react'
import { usePathname, useRouter } from 'next/navigation'
import { authClient } from '@/lib/auth/client'
import { openGooglePicker } from './google-picker'

type Page = 'templates' | 'variables' | 'documents' | 'prepare'
type Template = {
  id: string
  name: string
  documentId: string
  markers: string[]
  bindings: Record<
    string,
    { scope: 'global'; variableId: string } | { scope: 'local'; value: string }
  >
  createdAt: string
}
type TemplateDetail = {
  template: Template
  changed: boolean
  currentMarkers: string[]
}
type DocumentRecord = { id: string; templateName: string; createdAt: string }
type GlobalVariable = { id: string; key: string; label: string; value: string }
type ApiError = {
  error?: string
  cleanupPending?: boolean
  cleanupDocumentId?: string
}
class ApiRequestError extends Error {
  constructor(
    message: string,
    readonly status: number,
  ) {
    super(message)
  }
}

const labels: Record<Page, string> = {
  templates: 'Plantillas',
  variables: 'Variables globales',
  documents: 'Documentos',
  prepare: 'Preparar documento',
}
const sections = [
  ['templates', '▤'],
  ['variables', '◇'],
  ['documents', '▧'],
] as const

async function readJson<T>(url: string, init?: RequestInit): Promise<T> {
  const response = await fetch(url, init)
  if (!response.ok) {
    const body = (await response.json().catch(() => ({}))) as ApiError
    throw new ApiRequestError(
      body.error || 'No fue posible completar la acción. Inténtalo de nuevo.',
      response.status,
    )
  }
  return response.json() as Promise<T>
}
function jsonRequest(method: string, data: unknown): RequestInit {
  return {
    method,
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(data),
  }
}
function errorText(error: unknown): string {
  return error instanceof Error
    ? error.message
    : 'Ocurrió un error. Inténtalo de nuevo.'
}
function ActionLabel({
  pending,
  pendingText,
  children,
}: {
  pending: boolean
  pendingText: string
  children: React.ReactNode
}) {
  return (
    <span className="action-label">
      {pending && <span className="action-spinner" aria-hidden="true" />}
      {pending ? pendingText : children}
    </span>
  )
}
function markerLabel(key: string): string {
  return key
    .replaceAll('_', ' ')
    .replace(/^./, (letter) => letter.toLocaleUpperCase('es'))
}

export function Workspace() {
  const queryClient = useQueryClient()
  const { data: session, isPending: sessionPending } = authClient.useSession()
  const availability = useQuery({
    queryKey: ['auth-availability'],
    queryFn: () => readJson<{ configured: boolean }>('/api/auth/availability'),
  })
  const signedIn = Boolean(session?.user)
  const templatesQuery = useQuery({
    queryKey: ['templates'],
    queryFn: () => readJson<{ templates: Template[] }>('/api/templates'),
    enabled: signedIn,
  })
  const variablesQuery = useQuery({
    queryKey: ['variables'],
    queryFn: () => readJson<{ variables: GlobalVariable[] }>('/api/variables'),
    enabled: signedIn,
  })
  const templates = templatesQuery.data?.templates ?? []
  const variables = variablesQuery.data?.variables ?? []
  const router = useRouter()
  const pathname = usePathname()
  const routeId = /^\/plantillas\/([^/]+)$/.exec(pathname)?.[1]
  const page: Page = routeId
    ? 'prepare'
    : pathname === '/variables'
      ? 'variables'
      : pathname === '/documentos'
        ? 'documents'
        : 'templates'
  function setPage(next: Page, id?: string) {
    router.push(
      next === 'prepare' && id
        ? '/plantillas/' + encodeURIComponent(id)
        : next === 'variables'
          ? '/variables'
          : next === 'documents'
            ? '/documentos'
            : '/plantillas',
    )
  }
  const documentsQuery = useQuery({
    queryKey: ['documents'],
    queryFn: () => readJson<{ documents: DocumentRecord[] }>('/api/documents'),
    enabled: signedIn && page === 'documents',
  })
  const [template, setTemplate] = useState<Template | null>(null)
  const [draft, setDraft] = useState<Record<string, string>>({})
  const [selectedGlobals, setSelectedGlobals] = useState<
    Record<string, string>
  >({})
  const [templateChanged, setTemplateChanged] = useState(false)
  const [currentMarkers, setCurrentMarkers] = useState<string[]>([])
  const [query, setQuery] = useState('')
  const [pickerLoading, setPickerLoading] = useState(false)
  const [needsDriveConsent, setNeedsDriveConsent] = useState(false)
  const [newKey, setNewKey] = useState('')
  const [newLabel, setNewLabel] = useState('')
  const [newValue, setNewValue] = useState('')
  const [editing, setEditing] = useState<GlobalVariable | null>(null)
  const [formError, setFormError] = useState('')
  const [message, setMessageState] = useState('')
  const [feedbackKind, setFeedbackKind] = useState<'success' | 'error'>(
    'success',
  )
  const [feedbackVersion, setFeedbackVersion] = useState(0)
  const [feedbackPaused, setFeedbackPaused] = useState(false)
  const [cleanupDocumentId, setCleanupDocumentId] = useState('')
  const feedbackDuration = cleanupDocumentId
    ? 12000
    : feedbackKind === 'error'
      ? 7000
      : 4000
  function setMessage(value: string, kind: 'success' | 'error' = 'success') {
    setFeedbackKind(kind)
    setFeedbackPaused(false)
    setMessageState(value)
    setFeedbackVersion((version) => version + 1)
  }
  useEffect(() => {
    if (!message || feedbackPaused) return
    const timer = window.setTimeout(() => {
      setMessageState('')
      setCleanupDocumentId('')
    }, feedbackDuration)
    return () => window.clearTimeout(timer)
  }, [message, feedbackVersion, feedbackPaused, feedbackDuration])
  const disconnectDialog = useRef<HTMLDialogElement>(null)
  const mobileMenu = useRef<HTMLDialogElement>(null)
  const templateDialog = useRef<HTMLDialogElement>(null)
  const variableDialog = useRef<HTMLDialogElement>(null)
  const signIn = useMutation({
    mutationFn: async () => {
      const result = await authClient.signIn.social({
        provider: 'google',
        callbackURL: '/',
      })
      if (result.error)
        throw new Error(
          result.error.message || 'No se pudo conectar con Google.',
        )
    },
    onError: (error) => setMessage(errorText(error), 'error'),
  })
  const signOut = useMutation({
    mutationFn: async () => {
      const result = await authClient.signOut()
      if (result.error)
        throw new Error(result.error.message || 'No se pudo cerrar la sesión.')
    },
    onSuccess: () => {
      queryClient.clear()
      setPage('templates')
      setMessage('Sesión cerrada.')
    },
    onError: (error) => setMessage(errorText(error), 'error'),
  })
  const linkDrive = useMutation({
    mutationFn: async () => {
      const result = await authClient.linkSocial({
        provider: 'google',
        scopes: ['https://www.googleapis.com/auth/drive.file'],
        callbackURL: '/',
      })
      if (result.error)
        throw new Error(
          result.error.message || 'No se pudo autorizar Google Drive.',
        )
    },
    onError: (error) => setFormError(errorText(error)),
  })

  function navigate(next: Page) {
    setPage(next)
    setMessage('')
    mobileMenu.current?.close()
  }
  function openDialog(dialog: React.RefObject<HTMLDialogElement | null>) {
    setFormError('')
    dialog.current?.showModal()
  }
  const addTemplate = useMutation({
    mutationFn: (documentId: string) =>
      readJson<{ template: Template }>(
        '/api/templates',
        jsonRequest('POST', { documentId }),
      ),
    onSuccess: async () => {
      await queryClient.invalidateQueries({ queryKey: ['templates'] })
      templateDialog.current?.close()
      setMessage('Plantilla conectada correctamente.')
    },
    onError: (error) => {
      setFormError(errorText(error))
      if (!templateDialog.current?.open) templateDialog.current?.showModal()
    },
  })
  const saveVariable = useMutation({
    mutationFn: () =>
      editing
        ? readJson<{ variable: GlobalVariable }>(
            `/api/variables/${encodeURIComponent(editing.id)}`,
            jsonRequest('PATCH', { label: newLabel, value: newValue }),
          )
        : readJson<{ variable: GlobalVariable }>(
            '/api/variables',
            jsonRequest('POST', {
              key: newKey,
              label: newLabel,
              value: newValue,
            }),
          ),
    onSuccess: async () => {
      await queryClient.invalidateQueries({ queryKey: ['variables'] })
      variableDialog.current?.close()
      setMessage(editing ? 'Variable actualizada.' : 'Variable creada.')
    },
    onError: (error) => setFormError(errorText(error)),
  })
  async function saveBindings() {
    if (!template) throw new Error('Selecciona una plantilla.')
    if (templateChanged)
      throw new Error('Actualiza la plantilla antes de guardar.')
    const bindings = Object.fromEntries(
      template.markers.map((marker) => [
        marker,
        selectedGlobals[marker]
          ? { scope: 'global', variableId: selectedGlobals[marker] }
          : { scope: 'local', value: draft[marker] ?? '' },
      ]),
    )
    await readJson(
      '/api/templates/' + encodeURIComponent(template.id),
      jsonRequest('PATCH', { bindings }),
    )
  }
  const saveTemplate = useMutation({
    mutationFn: saveBindings,
    onSuccess: () => setMessage('Plantilla guardada.'),
    onError: (error) => setMessage(errorText(error), 'error'),
  })
  const generate = useMutation({
    mutationFn: async () => {
      if (!template) throw new Error('Selecciona una plantilla.')
      if (templateChanged)
        throw new Error('Actualiza la plantilla antes de generar el PDF.')
      await saveBindings()
      const response = await fetch(
        `/api/templates/${encodeURIComponent(template.id)}/pdf`,
        jsonRequest('POST', { values: draft }),
      )
      if (!response.ok) {
        const body = (await response.json().catch(() => ({}))) as ApiError
        if (
          body.cleanupPending &&
          body.cleanupDocumentId &&
          /^[A-Za-z0-9_-]+$/.test(body.cleanupDocumentId)
        )
          setCleanupDocumentId(body.cleanupDocumentId)
        throw new Error(body.error || 'No fue posible generar el PDF.')
      }
      if (!response.headers.get('content-type')?.includes('application/pdf'))
        throw new Error('El servidor no devolvió un PDF válido.')
      return {
        pdf: await response.blob(),
        cleanup: response.headers.get('X-Forma-Cleanup'),
        cleanupDocumentId: response.headers.get('X-Forma-Cleanup-Id'),
        historySaved: response.headers.get('X-Forma-History-Saved'),
      }
    },
    onSuccess: ({ pdf, cleanup, cleanupDocumentId: copyId, historySaved }) => {
      const objectUrl = URL.createObjectURL(pdf)
      const link = document.createElement('a')
      link.href = objectUrl
      link.download = `${template?.name || 'documento'}.pdf`
      link.click()
      setTimeout(() => URL.revokeObjectURL(objectUrl), 60_000)
      if (cleanup === 'failed' && copyId && /^[A-Za-z0-9_-]+$/.test(copyId))
        setCleanupDocumentId(copyId)
      setMessage(
        cleanup === 'failed'
          ? 'El PDF está listo, pero no se pudo eliminar la copia temporal en Drive.'
          : historySaved === 'false'
            ? 'El PDF está listo, pero no se guardó en el historial.'
            : 'Tu PDF se descargó correctamente.',
      )
      queryClient.invalidateQueries({ queryKey: ['documents'] })
    },
    onError: (error) => setMessage(errorText(error), 'error'),
  })
  function applyTemplate(item: Template) {
    setTemplate(item)
    setDraft(
      Object.fromEntries(
        item.markers.map((marker) => {
          const binding = item.bindings?.[marker]
          return [
            marker,
            binding?.scope === 'global'
              ? (variables.find(
                  (variable) => variable.id === binding.variableId,
                )?.value ?? '')
              : (binding?.value ?? ''),
          ]
        }),
      ),
    )
    setSelectedGlobals(
      Object.fromEntries(
        item.markers.flatMap((marker) => {
          const binding = item.bindings?.[marker]
          return binding?.scope === 'global'
            ? [[marker, binding.variableId]]
            : []
        }),
      ),
    )
  }
  const detailQuery = useQuery({
    queryKey: ['template-detail', routeId],
    queryFn: () =>
      readJson<TemplateDetail>(
        '/api/templates/' + encodeURIComponent(routeId!),
      ),
    enabled: signedIn && !!routeId,
  })
  useEffect(() => {
    if (!detailQuery.data || detailQuery.data.template.id !== routeId) return
    const {
      template: item,
      changed,
      currentMarkers: markers,
    } = detailQuery.data
    // eslint-disable-next-line react-hooks/set-state-in-effect
    applyTemplate(item)
    setTemplateChanged(changed)
    setCurrentMarkers(markers)
    // Initialize the draft only when the routed template is loaded.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [detailQuery.data, routeId])
  const disconnect = useMutation({
    mutationFn: () =>
      readJson('/api/templates/' + template!.id, { method: 'DELETE' }),
    onSuccess: async () => {
      disconnectDialog.current?.close()
      await queryClient.invalidateQueries({ queryKey: ['templates'] })
      queryClient.removeQueries({ queryKey: ['template-detail', routeId] })
      navigate('templates')
      setMessage('Plantilla desconectada.')
    },
  })
  const refreshTemplate = useMutation({
    mutationFn: () =>
      readJson<{ template: Template }>(
        `/api/templates/${encodeURIComponent(template!.id)}/refresh`,
        jsonRequest('POST', {}),
      ),
    onSuccess: ({ template: item }) => {
      applyTemplate(item)
      setTemplateChanged(false)
      setMessage('Plantilla actualizada. Revisa los valores antes de generar.')
    },
    onError: (error) => setMessage(errorText(error), 'error'),
  })
  function selectGlobal(marker: string, variableId: string) {
    setSelectedGlobals((current) => ({ ...current, [marker]: variableId }))
    const selected = variables.find((item) => item.id === variableId)
    setDraft((current) => ({ ...current, [marker]: selected?.value ?? '' }))
  }
  function openVariable(item?: GlobalVariable) {
    setEditing(item ?? null)
    setNewKey(item?.key ?? '')
    setNewLabel(item?.label ?? '')
    setNewValue(item?.value ?? '')
    openDialog(variableDialog)
  }
  async function chooseTemplate() {
    setFormError('')
    setNeedsDriveConsent(false)
    setPickerLoading(true)
    try {
      const config = await readJson<{
        accessToken: string
        apiKey: string
        appId: string
      }>('/api/google/picker-token')
      // Picker renders outside our dialog; an open native modal would make its iframe inert.
      templateDialog.current?.close()
      const documentId = await openGooglePicker(config)
      if (documentId) addTemplate.mutate(documentId)
    } catch (error) {
      setFormError(errorText(error))
      setNeedsDriveConsent(
        error instanceof ApiRequestError && error.status === 403,
      )
      if (!templateDialog.current?.open) templateDialog.current?.showModal()
    } finally {
      setPickerLoading(false)
    }
  }
  function submitVariable(event: FormEvent<HTMLFormElement>) {
    event.preventDefault()
    setFormError('')
    saveVariable.mutate()
  }
  const visible = templates.filter((item) =>
    item.name.toLocaleLowerCase('es').includes(query.toLocaleLowerCase('es')),
  )
  const active = page === 'prepare' ? 'templates' : page
  const nav = (
    <nav className="nav-list" aria-label="Secciones">
      {sections.map(([target, icon]) => (
        <button
          key={target}
          type="button"
          className={`nav-item ${active === target ? 'active' : ''}`}
          aria-current={active === target ? 'page' : undefined}
          onClick={() => navigate(target)}
        >
          <span className="nav-icon" aria-hidden="true">
            {icon}
          </span>
          <span>{labels[target]}</span>
        </button>
      ))}
    </nav>
  )
  const brand = (
    <div className="brand">
      <span className="brand-icon" aria-hidden="true">
        ◈
      </span>
      <span>
        contractor<span className="brand-dot">.</span>
      </span>
    </div>
  )

  return (
    <div className="app-shell">
      <aside className="sidebar" aria-label="Navegación principal">
        {brand}
        <p className="side-title">ESPACIO DE TRABAJO</p>
        {nav}
        <div className="profile">
          <span className="avatar" aria-hidden="true">
            {session?.user?.name?.slice(0, 1).toUpperCase() || 'F'}
          </span>
          <span>
            <strong>{session?.user?.name || 'Mi espacio'}</strong>
            <small>{session?.user?.email || 'Documentos'}</small>
          </span>
        </div>
      </aside>
      <dialog
        ref={mobileMenu}
        className="mobile-sheet"
        aria-labelledby="menu-title"
      >
        <div className="sheet-top">
          <span id="menu-title">Navegación</span>
          <button
            type="button"
            className="icon-button"
            aria-label="Cerrar menú"
            onClick={() => mobileMenu.current?.close()}
          >
            ×
          </button>
        </div>
        {brand}
        {nav}
      </dialog>
      <main className="main-area">
        <header className="topbar">
          <div className="topbar-left">
            <button
              className="mobile-menu-button icon-button"
              type="button"
              aria-label="Abrir menú"
              onClick={() => mobileMenu.current?.showModal()}
            >
              ☰
            </button>
            <p>
              Mi espacio <span aria-hidden="true">/</span>{' '}
              <strong>{labels[page]}</strong>
            </p>
          </div>
          {signedIn && (
            <button
              className="text-button"
              type="button"
              disabled={signOut.isPending}
              onClick={() => signOut.mutate()}
            >
              <ActionLabel
                pending={signOut.isPending}
                pendingText="Cerrando sesión…"
              >
                Cerrar sesión
              </ActionLabel>
            </button>
          )}
        </header>
        <div className="content">
          {message && (
            <div
              key={feedbackVersion}
              className={'feedback feedback-toast ' + feedbackKind}
              role={feedbackKind === 'error' ? 'alert' : 'status'}
              onMouseEnter={() => setFeedbackPaused(true)}
              onMouseLeave={() => setFeedbackPaused(false)}
              onFocus={() => setFeedbackPaused(true)}
              onBlur={(event) => {
                if (!event.currentTarget.contains(event.relatedTarget))
                  setFeedbackPaused(false)
              }}
            >
              <span className="feedback-icon" aria-hidden="true">
                {feedbackKind === 'error' ? '!' : '✓'}
              </span>
              <div className="feedback-content">
                <strong>
                  {feedbackKind === 'error'
                    ? 'No se completó la acción'
                    : 'Acción completada'}
                </strong>
                <span>{message}</span>
                {cleanupDocumentId && (
                  <>
                    {' '}
                    No se pudo eliminar la copia temporal.{' '}
                    <a
                      href={`https://docs.google.com/document/d/${encodeURIComponent(cleanupDocumentId)}/edit`}
                      target="_blank"
                      rel="noreferrer"
                    >
                      Abrir copia en Google Docs
                    </a>{' '}
                    para revisarla y eliminarla manualmente.
                  </>
                )}
              </div>
              <button
                className="icon-button"
                type="button"
                aria-label="Cerrar aviso"
                onClick={() => {
                  setMessage('')
                  setCleanupDocumentId('')
                }}
              >
                ×
              </button>
              <span
                className="feedback-progress"
                aria-hidden="true"
                style={{
                  animationDuration: `${feedbackDuration}ms`,
                  animationPlayState: feedbackPaused ? 'paused' : 'running',
                }}
              />
            </div>
          )}
          {!signedIn ? (
            <section className="welcome panel">
              <div className="welcome-icon" aria-hidden="true">
                ◈
              </div>
              <p className="eyebrow">TUS DOCUMENTOS, MÁS SIMPLES</p>
              <h1>De una plantilla a tu próximo documento.</h1>
              <p>
                Conecta Google para usar tus plantillas de Docs y preparar
                documentos con tus propios datos.
              </p>
              {availability.data?.configured ? (
                <button
                  type="button"
                  className="button primary"
                  disabled={sessionPending || signIn.isPending}
                  onClick={() => signIn.mutate()}
                >
                  <ActionLabel
                    pending={signIn.isPending}
                    pendingText="Conectando con Google…"
                  >
                    Continuar con Google
                  </ActionLabel>
                </button>
              ) : availability.isPending ? (
                <p>Cargando configuración…</p>
              ) : (
                <p className="notice">
                  La conexión con Google aún no está configurada. Revisa la
                  configuración del servidor para continuar.
                </p>
              )}
            </section>
          ) : (
            <>
              {page === 'templates' && (
                <>
                  <div className="page-heading">
                    <div>
                      <p className="eyebrow">TU ESPACIO DE TRABAJO</p>
                      <h1>Plantillas</h1>
                      <p>
                        Tus documentos, listos para convertirse en algo nuevo.
                      </p>
                    </div>
                    <button
                      className="button primary"
                      type="button"
                      onClick={() => openDialog(templateDialog)}
                    >
                      ＋ &nbsp; Conectar plantilla
                    </button>
                  </div>
                  <div className="intro">
                    <div>
                      <strong>
                        Una plantilla, muchos documentos{' '}
                        <span aria-hidden="true">✦</span>
                      </strong>
                      <p>
                        Conecta un Google Doc, configura sus variables y genera
                        un PDF.
                      </p>
                    </div>
                  </div>
                  <div className="section-heading">
                    <h2>
                      Tus plantillas{' '}
                      <span className="count">{visible.length}</span>
                    </h2>
                    <label className="search">
                      <span aria-hidden="true">⌕</span>
                      <span className="sr-only">Buscar plantillas</span>
                      <input
                        value={query}
                        onChange={(event) => setQuery(event.target.value)}
                        placeholder="Buscar plantilla"
                      />
                    </label>
                  </div>
                  {templatesQuery.isPending ? (
                    <div className="panel empty">Cargando plantillas…</div>
                  ) : templatesQuery.error ? (
                    <div className="panel empty">
                      <h2>No pudimos cargar tus plantillas</h2>
                      <p>{errorText(templatesQuery.error)}</p>
                      <button
                        type="button"
                        className="button"
                        disabled={templatesQuery.isFetching}
                        onClick={() => templatesQuery.refetch()}
                      >
                        <ActionLabel
                          pending={templatesQuery.isFetching}
                          pendingText="Cargando…"
                        >
                          Reintentar
                        </ActionLabel>
                      </button>
                    </div>
                  ) : visible.length ? (
                    <div className="cards">
                      {visible.map((item, index) => (
                        <article className="template-card" key={item.id}>
                          <div
                            className={`cover ${['violet', 'blue', 'peach'][index % 3]}`}
                            aria-hidden="true"
                          >
                            <div className="paper-icon">
                              <i />
                              <i />
                              <i />
                              <i />
                            </div>
                          </div>
                          <div className="card-content">
                            <h3>{item.name}</h3>
                            <p>
                              Google Docs · {item.markers.length}{' '}
                              {item.markers.length === 1
                                ? 'variable'
                                : 'variables'}
                            </p>
                            <div className="card-footer">
                              <button
                                className="button primary"
                                type="button"
                                onClick={() => setPage('prepare', item.id)}
                              >
                                Preparar <span aria-hidden="true">→</span>
                              </button>
                            </div>
                          </div>
                        </article>
                      ))}
                    </div>
                  ) : (
                    <div className="panel empty">
                      <div className="empty-icon" aria-hidden="true">
                        ▤
                      </div>
                      <h2>
                        {query
                          ? 'No encontramos plantillas'
                          : 'Conecta tu primera plantilla'}
                      </h2>
                      <p>
                        {query
                          ? 'Prueba con otro nombre.'
                          : 'Elige un documento de Google Docs para empezar.'}
                      </p>
                      {!query && (
                        <button
                          className="button"
                          type="button"
                          onClick={() => openDialog(templateDialog)}
                        >
                          Conectar plantilla
                        </button>
                      )}
                    </div>
                  )}
                </>
              )}
              {page === 'variables' && (
                <>
                  <div className="page-heading">
                    <div>
                      <p className="eyebrow">TU INFORMACIÓN REUTILIZABLE</p>
                      <h1>Variables globales</h1>
                      <p>
                        Configura una vez los datos que usas en varias
                        plantillas.
                      </p>
                    </div>
                    <button
                      className="button primary"
                      type="button"
                      onClick={() => openVariable()}
                    >
                      ＋ &nbsp; Nueva variable
                    </button>
                  </div>
                  <div className="intro">
                    <div>
                      <strong>Un cambio, varias plantillas</strong>
                      <p>
                        Usa tus valores guardados para completar futuros
                        documentos.
                      </p>
                    </div>
                  </div>
                  <div className="section-heading">
                    <h2>
                      Tus variables{' '}
                      <span className="count">{variables.length}</span>
                    </h2>
                  </div>
                  {variablesQuery.isPending ? (
                    <div className="panel empty">Cargando variables…</div>
                  ) : variablesQuery.error ? (
                    <div className="panel empty">
                      <h2>No pudimos cargar tus variables</h2>
                      <p>{errorText(variablesQuery.error)}</p>
                      <button
                        className="button"
                        type="button"
                        disabled={variablesQuery.isFetching}
                        onClick={() => variablesQuery.refetch()}
                      >
                        <ActionLabel
                          pending={variablesQuery.isFetching}
                          pendingText="Cargando…"
                        >
                          Reintentar
                        </ActionLabel>
                      </button>
                    </div>
                  ) : variables.length ? (
                    <div className="panel table-wrap">
                      <table>
                        <thead>
                          <tr>
                            <th scope="col">VARIABLE</th>
                            <th scope="col">VALOR</th>
                            <th scope="col">
                              <span className="sr-only">Acciones</span>
                            </th>
                          </tr>
                        </thead>
                        <tbody>
                          {variables.map((item) => (
                            <tr key={item.id}>
                              <td>
                                <strong>{item.label}</strong>
                                <small>{`{{${item.key}}}`}</small>
                              </td>
                              <td>{item.value}</td>
                              <td>
                                <button
                                  className="text-button"
                                  type="button"
                                  aria-label={`Editar ${item.label}`}
                                  onClick={() => openVariable(item)}
                                >
                                  Editar
                                </button>
                              </td>
                            </tr>
                          ))}
                        </tbody>
                      </table>
                    </div>
                  ) : (
                    <div className="panel empty">
                      <div className="empty-icon" aria-hidden="true">
                        ◇
                      </div>
                      <h2>Aún no hay variables globales</h2>
                      <p>
                        Guarda un valor para reutilizarlo al preparar
                        documentos.
                      </p>
                      <button
                        className="button"
                        type="button"
                        onClick={() => openVariable()}
                      >
                        Crear variable
                      </button>
                    </div>
                  )}
                </>
              )}
              {page === 'documents' && (
                <div className="page-heading">
                  <div>
                    <p className="eyebrow">TUS ARCHIVOS GENERADOS</p>
                    <h1>Documentos</h1>
                    <p>Los PDF se descargan a tu dispositivo al generarlos.</p>
                  </div>
                </div>
              )}
              {page === 'documents' && documentsQuery.isPending && (
                <div className="panel empty">Cargando documentos…</div>
              )}
              {page === 'documents' && documentsQuery.error && (
                <div className="panel empty">
                  <h2>No pudimos cargar el historial</h2>
                  <p>{errorText(documentsQuery.error)}</p>
                  <button
                    className="button"
                    type="button"
                    disabled={documentsQuery.isFetching}
                    onClick={() => documentsQuery.refetch()}
                  >
                    <ActionLabel
                      pending={documentsQuery.isFetching}
                      pendingText="Cargando…"
                    >
                      Reintentar
                    </ActionLabel>
                  </button>
                </div>
              )}
              {page === 'documents' &&
                documentsQuery.data &&
                documentsQuery.data.documents.length > 0 && (
                  <div className="panel table-wrap">
                    <table>
                      <thead>
                        <tr>
                          <th>PLANTILLA</th>
                          <th>FECHA</th>
                        </tr>
                      </thead>
                      <tbody>
                        {documentsQuery.data.documents.map((document) => (
                          <tr key={document.id}>
                            <td>{document.templateName}</td>
                            <td>
                              {new Date(document.createdAt).toLocaleString(
                                'es',
                              )}
                            </td>
                          </tr>
                        ))}
                      </tbody>
                    </table>
                    <p className="history-note">
                      Este historial no almacena los PDF. Los archivos se
                      guardan en tu dispositivo al descargarlos.
                    </p>
                  </div>
                )}
              {page === 'documents' &&
                documentsQuery.data &&
                documentsQuery.data.documents.length === 0 && (
                  <div className="panel empty">
                    <div className="empty-icon" aria-hidden="true">
                      ▧
                    </div>
                    <h2>Prepara un documento</h2>
                    <p>
                      Selecciona una plantilla para generar y descargar tu PDF.
                    </p>
                    <button
                      className="button"
                      type="button"
                      onClick={() => navigate('templates')}
                    >
                      Ver plantillas
                    </button>
                  </div>
                )}
              {page === 'prepare' && template && (
                <>
                  <div className="page-heading">
                    <div>
                      <button
                        className="text-button"
                        type="button"
                        onClick={() => navigate('templates')}
                      >
                        ← Volver a plantillas
                      </button>
                      <h1>{template.name}</h1>
                      <p>Completa los datos antes de generar el documento.</p>
                    </div>
                    <a
                      className="button button-link"
                      href={`https://docs.google.com/document/d/${encodeURIComponent(template.documentId)}/edit`}
                      target="_blank"
                      rel="noreferrer"
                    >
                      ↗ &nbsp; Abrir en Google Docs
                    </a>
                    <button
                      type="button"
                      className="button"
                      onClick={() => disconnectDialog.current?.showModal()}
                    >
                      Desconectar
                    </button>
                  </div>
                  <div className="preparation">
                    <section className="panel">
                      <div className="panel-heading">
                        <div>
                          <h2>Datos del documento</h2>
                          <p>{template.markers.length} variables detectadas</p>
                        </div>
                      </div>
                      <form
                        className="fields"
                        onSubmit={(event) => {
                          event.preventDefault()
                          setMessage('')
                          setCleanupDocumentId('')
                          generate.mutate()
                        }}
                      >
                        {templateChanged && (
                          <div className="warning-box" role="alert">
                            <strong>La plantilla cambió en Google Docs.</strong>
                            <p>
                              Revisa el documento antes de actualizar. Variables
                              actuales:{' '}
                              {currentMarkers.length
                                ? currentMarkers
                                    .map((marker) => `{{${marker}}}`)
                                    .join(', ')
                                : 'ninguna'}
                              .
                            </p>
                            <button
                              type="button"
                              className="button"
                              disabled={refreshTemplate.isPending}
                              onClick={() => refreshTemplate.mutate()}
                            >
                              <ActionLabel
                                pending={refreshTemplate.isPending}
                                pendingText="Actualizando…"
                              >
                                Actualizar plantilla
                              </ActionLabel>
                            </button>
                          </div>
                        )}
                        {template.markers.length ? (
                          template.markers.map((marker) => (
                            <div className="field" key={marker}>
                              <div className="field-heading">
                                <label htmlFor={`value-${marker}`}>
                                  {markerLabel(marker)}
                                </label>
                                <span
                                  className={`scope ${selectedGlobals[marker] ? 'global' : ''}`}
                                >
                                  {selectedGlobals[marker] ? 'Global' : 'Local'}
                                </span>
                              </div>
                              <small className="field-marker">{`{{${marker}}}`}</small>
                              <select
                                aria-label={`Origen de ${markerLabel(marker)}`}
                                value={selectedGlobals[marker] ?? ''}
                                onChange={(event) =>
                                  selectGlobal(marker, event.target.value)
                                }
                              >
                                <option value="">
                                  Valor para este documento
                                </option>
                                {variables.map((variable) => (
                                  <option key={variable.id} value={variable.id}>
                                    Global: {variable.label}
                                  </option>
                                ))}
                              </select>
                              <input
                                id={`value-${marker}`}
                                value={draft[marker] ?? ''}
                                onChange={(event) =>
                                  setDraft((current) => ({
                                    ...current,
                                    [marker]: event.target.value,
                                  }))
                                }
                                required
                                pattern=".*\S.*"
                                title="Escribe un valor"
                              />
                              <small>
                                {selectedGlobals[marker]
                                  ? 'Editar este valor no modifica la variable global guardada.'
                                  : 'Este valor local se guardará en la plantilla al generar.'}
                              </small>
                            </div>
                          ))
                        ) : (
                          <p>
                            Esta plantilla no contiene variables. Puedes generar
                            una copia en PDF.
                          </p>
                        )}
                        <div className="hint-box">
                          Al generar, se guardan los vínculos y los valores
                          locales en esta plantilla. Los valores globales no se
                          modifican.
                        </div>
                        <div className="actions">
                          <button
                            className="button"
                            type="button"
                            disabled={
                              templateChanged ||
                              saveTemplate.isPending ||
                              generate.isPending
                            }
                            onClick={() => {
                              setMessage('')
                              saveTemplate.mutate()
                            }}
                          >
                            <ActionLabel
                              pending={saveTemplate.isPending}
                              pendingText="Guardando…"
                            >
                              Guardar
                            </ActionLabel>
                          </button>
                          <button
                            className="button primary"
                            type="submit"
                            disabled={
                              generate.isPending ||
                              saveTemplate.isPending ||
                              templateChanged
                            }
                          >
                            <ActionLabel
                              pending={generate.isPending}
                              pendingText="Generando…"
                            >
                              Generar PDF →
                            </ActionLabel>
                          </button>
                        </div>
                      </form>
                    </section>
                    <section className="panel info-panel">
                      <div className="empty-icon" aria-hidden="true">
                        ▧
                      </div>
                      <h2>Tu documento en Google Docs</h2>
                      <p>
                        Revisa el contenido y el formato en la plantilla. Cuando
                        generes el PDF, utilizaremos los valores que ingresaste
                        aquí.
                      </p>
                      <a
                        href={`https://docs.google.com/document/d/${encodeURIComponent(template.documentId)}/edit`}
                        target="_blank"
                        rel="noreferrer"
                        className="text-button"
                      >
                        Abrir plantilla ↗
                      </a>
                    </section>
                  </div>
                </>
              )}
            </>
          )}
        </div>
      </main>
      <dialog
        ref={disconnectDialog}
        className="form-dialog"
        aria-labelledby="disconnect-title"
      >
        <h2 id="disconnect-title">Desconectar plantilla</h2>
        <p>
          Se eliminarán los valores locales y vínculos. El archivo de Google y
          las variables globales se conservan.
        </p>
        <div className="dialog-actions">
          <button
            type="button"
            className="button"
            disabled={disconnect.isPending}
            onClick={() => disconnectDialog.current?.close()}
          >
            Cancelar
          </button>
          <button
            type="button"
            className="button primary"
            disabled={disconnect.isPending}
            onClick={() => disconnect.mutate()}
          >
            <ActionLabel
              pending={disconnect.isPending}
              pendingText="Desconectando…"
            >
              Desconectar
            </ActionLabel>
          </button>
        </div>
        {disconnect.error && <p role="alert">{errorText(disconnect.error)}</p>}
      </dialog>
      <dialog
        ref={templateDialog}
        className="form-dialog"
        aria-labelledby="template-dialog-title"
        onClose={() => setFormError('')}
      >
        <div className="dialog-heading">
          <h2 id="template-dialog-title">Conectar plantilla</h2>
          <button
            className="icon-button"
            type="button"
            aria-label="Cerrar"
            onClick={() => templateDialog.current?.close()}
          >
            ×
          </button>
        </div>
        <p>
          Selecciona un documento de Google Docs. Solo se dará acceso al archivo
          que elijas.
        </p>
        {formError && (
          <p className="form-error" role="alert">
            {formError}
          </p>
        )}
        <div className="dialog-actions">
          <button
            className="button"
            type="button"
            onClick={() => templateDialog.current?.close()}
          >
            Cancelar
          </button>
          <button
            className="button primary"
            type="button"
            onClick={chooseTemplate}
            disabled={pickerLoading || addTemplate.isPending}
          >
            {pickerLoading || addTemplate.isPending
              ? 'Conectando…'
              : 'Seleccionar documento'}
          </button>
        </div>
        {needsDriveConsent && (
          <button
            type="button"
            className="text-button connect-drive"
            disabled={linkDrive.isPending}
            onClick={() => linkDrive.mutate()}
          >
            <ActionLabel
              pending={linkDrive.isPending}
              pendingText="Abriendo Google…"
            >
              Autorizar acceso a Google Drive
            </ActionLabel>
          </button>
        )}
      </dialog>
      <dialog
        ref={variableDialog}
        className="form-dialog"
        aria-labelledby="variable-dialog-title"
        onClose={() => setFormError('')}
      >
        <form onSubmit={submitVariable}>
          <div className="dialog-heading">
            <h2 id="variable-dialog-title">
              {editing ? 'Editar variable global' : 'Nueva variable global'}
            </h2>
            <button
              className="icon-button"
              type="button"
              aria-label="Cerrar"
              onClick={() => variableDialog.current?.close()}
            >
              ×
            </button>
          </div>
          <p>Este valor estará disponible para tus plantillas.</p>
          <div className="field">
            <label htmlFor="variable-label">Nombre</label>
            <input
              id="variable-label"
              value={newLabel}
              onChange={(event) => setNewLabel(event.target.value)}
              required
              autoFocus
            />
          </div>
          {!editing && (
            <div className="field">
              <label htmlFor="variable-key">Identificador</label>
              <input
                id="variable-key"
                value={newKey}
                onChange={(event) => setNewKey(event.target.value)}
                required
                pattern="[a-z][a-z0-9_]{0,63}"
                title="Usa letras minúsculas, números y guion bajo; empieza con una letra."
                placeholder="nombre_empresa"
              />
              <small>Letras minúsculas, números y guion bajo.</small>
            </div>
          )}
          <div className="field">
            <label htmlFor="variable-value">Valor</label>
            <input
              id="variable-value"
              value={newValue}
              onChange={(event) => setNewValue(event.target.value)}
              required
            />
          </div>
          {formError && (
            <p className="form-error" role="alert">
              {formError}
            </p>
          )}
          <div className="dialog-actions">
            <button
              className="button"
              type="button"
              onClick={() => variableDialog.current?.close()}
            >
              Cancelar
            </button>
            <button
              className="button primary"
              type="submit"
              disabled={saveVariable.isPending}
            >
              <ActionLabel
                pending={saveVariable.isPending}
                pendingText="Guardando…"
              >
                Guardar variable
              </ActionLabel>
            </button>
          </div>
        </form>
      </dialog>
    </div>
  )
}
