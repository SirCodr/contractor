# Plan técnico: integración Google y persistencia

Relacionado: `../../.agents/specs/documentos.spec.md`. Estrategia revisable.

1. Usar Neon Postgres en proyecto dedicado con migraciones; Better Auth y sesión verificadas en servidor. Modelar usuarios, plantillas, variables globales/locales y registros de documentos con aislamiento por usuario.
2. Habilitar inicio Google y autorización de archivos con el alcance mínimo viable; proteger credenciales, renovar tokens y manejar revocación. Usar Google Picker con `drive.file`; un token temporal y acotado podrá estar solo en memoria del navegador para el selector. Aclarar limitaciones de enlace/ID y scopes. Tokens y documentos no van a logs.
3. Inspeccionar plantilla autorizada, guardar referencias y vincular marcadores; confirmar cambios; generar sobre copia, comprobar sustituciones, exportar PDF y gestionar limpieza. Gestionar revisiones y condiciones de concurrencia verificables.
4. Conectar interfaz a datos reales con estados de carga, vacíos, error y éxito. Descartar datos inventados. Sidebar fijo y sheet accesible en móvil, validación por campo y navegación clara.
5. Validar con pruebas aisladas, control de acceso por usuario, respuestas Google simuladas y eventualmente conexión y PDF reales con cuenta autorizada; build y ejecución mediante npm start. Documentar configuración pendiente sin revelar secretos.

Riesgos: credenciales OAuth y configuración de consentimiento pueden requerir intervención en Google Cloud; la precisión de exportación, límites de API y cambios de plantilla deben contrastarse con un documento real. Nunca tratar una prueba simulada como comprobación de Google real.

