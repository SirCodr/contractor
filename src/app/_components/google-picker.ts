'use client'

type PickerResult = { action?: string; docs?: { id?: string }[] }
type PickerInstance = { setVisible(visible: boolean): void }
type PickerView = { setMimeTypes(mimeTypes: string): PickerView }
type PickerBuilder = {
  setAppId(value: string): PickerBuilder
  setDeveloperKey(value: string): PickerBuilder
  setOAuthToken(value: string): PickerBuilder
  addView(view: PickerView): PickerBuilder
  setCallback(callback: (result: PickerResult) => void): PickerBuilder
  build(): PickerInstance
}
type GooglePicker = {
  DocsView: new () => PickerView
  PickerBuilder: new () => PickerBuilder
}
declare global {
  interface Window {
    gapi?: {
      load(
        name: string,
        options: {
          callback: () => void
          onerror: () => void
          timeout: number
          ontimeout: () => void
        },
      ): void
    }
    google?: { picker?: GooglePicker }
  }
}

let scriptPromise: Promise<void> | undefined
function loadScript(): Promise<void> {
  if (window.gapi) return Promise.resolve()
  if (!scriptPromise) {
    scriptPromise = new Promise<void>((resolve, reject) => {
      const script = document.createElement('script')
      script.src = 'https://apis.google.com/js/api.js'
      script.onload = () => resolve()
      script.onerror = () => {
        script.remove()
        scriptPromise = undefined
        reject(new Error('No se pudo cargar el selector de Google.'))
      }
      document.head.appendChild(script)
    })
  }
  return scriptPromise
}

export async function openGooglePicker(config: {
  accessToken: string
  apiKey: string
  appId: string
}): Promise<string | null> {
  await loadScript()
  await new Promise<void>((resolve, reject) => {
    if (!window.gapi)
      return reject(new Error('No se pudo abrir el selector de Google.'))
    window.gapi.load('picker', {
      callback: resolve,
      onerror: () =>
        reject(new Error('No se pudo abrir el selector de Google.')),
      timeout: 15000,
      ontimeout: () =>
        reject(
          new Error(
            'El selector de Google tardó demasiado. Inténtalo de nuevo.',
          ),
        ),
    })
  })
  const picker = window.google?.picker
  if (!picker) throw new Error('No se pudo abrir el selector de Google.')
  return new Promise((resolve) => {
    const view = new picker.DocsView().setMimeTypes(
      'application/vnd.google-apps.document,application/vnd.openxmlformats-officedocument.wordprocessingml.document',
    )
    new picker.PickerBuilder()
      .setAppId(config.appId)
      .setDeveloperKey(config.apiKey)
      .setOAuthToken(config.accessToken)
      .addView(view)
      .setCallback((result) => {
        if (result.action === 'picked') resolve(result.docs?.[0]?.id ?? null)
        if (result.action === 'cancel') resolve(null)
      })
      .build()
      .setVisible(true)
  })
}
