# Configuración de Better Auth con Neon

La aplicación usa Better Auth autoalojado y Postgres de Neon. El inicio de sesión usa Google; el permiso `drive.file` se solicita por separado al conectar una plantilla. Los tokens OAuth se cifran antes de almacenarse (`account.encryptOAuthTokens`). El secreto de Better Auth debe persistir entre reinicios y mantenerse fuera del repositorio; su pérdida invalida los datos cifrados y las sesiones.

Variables de entorno del servidor:

- `DATABASE_URL`: conexión Neon para la aplicación (preferiblemente pooler).
- `DATABASE_URL_UNPOOLED`: conexión directa para migraciones y pruebas de base.
- `BETTER_AUTH_SECRET`: secreto aleatorio de al menos 32 caracteres.
- `BETTER_AUTH_URL`: origen completo de la app, p. ej. `http://localhost:3000`.
- `GOOGLE_CLIENT_ID` y `GOOGLE_CLIENT_SECRET`: credenciales OAuth web de Google. Configurar `{BETTER_AUTH_URL}/api/auth/callback/google` como URI exacta en la consola Google.
- `GOOGLE_PICKER_API_KEY` y `GOOGLE_CLOUD_PROJECT_NUMBER`: proyecto habilitado para Google Picker; clave restringida por aplicación y API según corresponda.

Ejecutar en entorno local de desarrollo, contra la base prevista:

```powershell
node --env-file=.env.local scripts/migrate-auth.mjs
```

El script usa el adaptador de migración de Better Auth sobre la conexión directa. Ejecutar migraciones en ramas aisladas antes de cualquier entorno con datos. No envía ni imprime credenciales. Una prueba optativa sobre una **base de pruebas** crea registros sintéticos y los elimina al finalizar:

```powershell
node --env-file=.env.local scripts/verify-auth-neon.mjs
```

Los endpoints genéricos de Better Auth que exponen o renuevan tokens OAuth se bloquean en el handler público; el servidor utiliza la API interna. La única excepción de acceso a token desde navegador es el token de acceso de corta duración entregado en memoria al selector Google Picker. No enviar ni almacenar refresh tokens en el cliente.

El inicio de sesión real, consentimiento incremental `drive.file`, retorno de OAuth, autorización de archivos, renovación del token y revocación deben verificarse con un documento de prueba. Configurar la Google Drive API, Docs API y Picker API y la pantalla de consentimiento correspondiente en Google Cloud.
