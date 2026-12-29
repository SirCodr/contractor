# Reglas del proyecto

Estas reglas adaptan `.agents/rules/RULES.md` de `D:\Desarrollo\contrato-generador` al producto actual. La aplicación administra plantillas de Google Docs, variables globales y locales y documentos PDF. No promete validez jurídica ni ejecuta código desde las plantillas.

## Arquitectura

- Next.js App Router, TypeScript y Server Components por defecto. Mantén el estado interactivo donde haga falta. Lógica de dominio separada de interfaz e infraestructura; servicios externos detrás de interfaces comprobables.
- Código de uso exclusivo junto a su ruta; componentes específicos en `_components`, compartidos en `components`, primitivos en `components/ui`. Ubica constantes, hooks, tipos y stores junto al dominio que los usa; comparte solo cuando sea necesario.
- TanStack Query para sincronización cliente si se necesita, Zustand solo para estado global complejo; evita añadirlos sin un caso real. No uses useEffect para fetching: prefiere lectura en servidor, acciones o una biblioteca de consultas.
- Los secretos, refresh tokens y operaciones Google residen en servidor; cada operación se autoriza para su usuario. Excepción acotada: Google Picker puede recibir un token de acceso de corta duración solo en memoria del navegador, sin persistencia ni registros, para seleccionar archivos con `drive.file`. Iniciar sesión no concede por sí solo acceso a un documento. El original de la plantilla nunca se modifica.
- La generación debe trabajar sobre una copia, verificar marcadores y valores, no reemplazar recursivamente valores, generar un PDF real y gestionar errores y limpieza. No afirmar que la vista previa es fiel hasta comprobarlo. No registrar datos de contratos, valores o tokens.

## Estilo

- Variables y funciones en camelCase; componentes en PascalCase; archivos en kebab-case. Evita variables globales y números mágicos. Imports y rutas claros. Conventional Commits; registra TODOs útiles con @todo y contexto.
- Prettier sin punto y coma y con comillas simples; ESLint. Tailwind mobile-first y `cn` para clases condicionales cuando corresponda. Preferir componentes accesibles y nativos.
- Valida los límites con Zod, preferiblemente esquemas por dominio. La validación no sustituye el escape contextual de React ni la sanitización de HTML cuando corresponda.
- No aplicar memoización indiscriminada; mide antes de optimizar. Extrae hooks reutilizables. Usa Suspense y límites de error cuando ayuden a una ruta real. Maneja errores asíncronos y muestra mensajes útiles sin stack traces.

## Calidad y seguridad

- Pruebas significativas para reglas críticas, formularios y operaciones externas; objetivo orientativo de 80 % unitario y cobertura E2E de flujos críticos, sin presentar porcentajes como garantías. Ejecuta lint, pruebas y build antes de entregar; verifica UI en navegador y teclado.
- Los cambios de valor global afectan generaciones futuras, no PDFs previos. Las colisiones global/local y variables faltantes se resuelven explícitamente. Los documentos, variables y snapshots se aíslan por usuario.
- Ningún secreto en repositorio; configuración en entorno. Minimiza datos sensibles, retención y privilegios; almacenamiento local no implica cifrado. Nunca registrar documentos completos o secretos. Manejar autorización, revocación y fallos sin perder trabajo.
- Mantén dependencias oficiales y actualizadas, revisa changelogs antes de actualizar; evita obsoletas. Preferir optimizaciones de Next para imágenes, revalidación explícita y objetivo LCP inferior a 2,5 s cuando haya métricas reales.

## Entrega y operación

- Revisiones mediante PR y listas de comprobación; hooks de lint y pruebas en CI cuando se configure el repositorio remoto. Producción: despliegue controlado, reversión identificable, métricas y observabilidad sin datos sensibles; Sentry/Pino son opciones, no herramientas ya configuradas. No crear despliegues automáticos ni prometer soporte operativo sin configuración y autorización.
- La guía anterior mencionaba Airbnb, shadcn, React Hook Form, Sonner, Vercel, hooks y automatización: evaluar su adopción en su fase, no fingir que existen. Revisar mensualmente dependencias cuando exista mantenimiento operativo. Extensiones VS Code recomendadas: ESLint, Prettier, GitLens y Tailwind.

