# Integración de Google: contrato y plan pendiente

Este archivo es una propuesta técnica. El proyecto **aún no implementa inicio de sesión, autorización de Google, selección de archivos ni almacenamiento de tokens**. No se deben habilitar acciones conectadas hasta completar y verificar los puntos siguientes.

## Objetivo y decisiones

- Inicio de sesión y autorización de Drive son pasos distintos. Vincularlos a una identidad de usuario interna y verificar esa identidad y la titularidad de cada plantilla en el servidor antes de leer o generar un documento.
- Usar el flujo OAuth 2.0 de código de autorización en servidor, con una biblioteca mantenida (por ejemplo Auth.js o una biblioteca OIDC estándar) que verifique `state`, PKCE S256, nonce cuando corresponda y la identidad OIDC. No desarrollar el protocolo manualmente.
- Solicitar los permisos mínimos por archivo, inicialmente `https://www.googleapis.com/auth/drive.file`, y validar el comportamiento del acceso a Docs, copia, reemplazo, exportación y eliminación con ese permiso antes de ampliar scopes. Un ID de archivo no otorga acceso.
- Si se usa Google Picker, diseñar explícitamente su modelo de autorización y exposición: el requisito actual es **no entregar tokens al navegador**, por lo que no se debe afirmar que Picker encaja sin confirmar una alternativa compatible. Considerar la integración de Drive «Abrir con» o elegir otra experiencia según la documentación y una prueba real.
- Los tokens de Google no deben aparecer en sesiones serializadas al navegador, respuestas API, HTML, localStorage, logs, errores o capturas. La sesión solo contendrá identificadores y datos de presentación no secretos. Las llamadas a la API de Google se harán en servidor mediante el gateway existente.
- No pedir acceso offline hasta confirmar que hace falta. Si se requiere, almacenar refresh tokens cifrados en reposo en un almacén persistente de servidor; separar las claves de cifrado del almacenamiento, proporcionar rotación y control de acceso por usuario. La alternativa de usar solo tokens de corta duración con autorización renovada durante la sesión requiere verificar la experiencia de reconexión.
- Se necesita una decisión de persistencia de usuarios, sesiones, variables y metadatos antes de escoger adaptador y almacenamiento de tokens. No guardar secretos en variables de entorno públicas ni en IndexedDB.

## Variables previstas (sin valores reales)

La elección final de biblioteca determina los nombres exactos. Si se adopta Auth.js, los nombres convencionales que se deben verificar al integrarlo son:

- `AUTH_GOOGLE_ID`: identificador del cliente OAuth de tipo aplicación web.
- `AUTH_GOOGLE_SECRET`: secreto del cliente OAuth, solo en servidor.
- `AUTH_SECRET`: secreto de sesión del framework, generado de forma segura y disponible únicamente en servidor.
- URL de base de datos y clave de cifrado: nombres y formato pendientes de la solución de almacenamiento elegida; no reutilizar `AUTH_SECRET` sin un diseño explícito de derivación y rotación.

En Google Cloud hay que crear un cliente OAuth web, configurar la pantalla de consentimiento y las URI de redirección exactas para cada entorno, activar las API necesarias y, si la aplicación está en modo de prueba, agregar los usuarios de prueba correspondientes. No pegar valores reales en el repositorio ni en las pruebas.

## Secuencia de implementación

1. Decidir persistencia, protección de tokens y método para seleccionar archivos sin divulgar un token al navegador; revisar versiones actuales del proveedor y su documentación.
2. Integrar biblioteca de sesión mantenida, callback y verificación de origen, cookies HttpOnly/Secure/SameSite apropiadas y protección CSRF. Restringir URI de retorno a destinos de confianza.
3. Solicitar consentimiento incremental con mínimo alcance y manejar permisos denegados, revocados y sesión expirada. Asociar cada archivo al usuario autorizado, no confiar en IDs enviados por el cliente como prueba de acceso.
4. Conectar una operación de servidor autenticada a `createGoogleGateway`. Al generar, identificar el usuario y obtener la credencial de su almacén de servidor, nunca desde el request del navegador; impedir respuestas o registros con documentos, tokens o cuerpo de error de Google.
5. Implementar desconexión: revocar acceso cuando corresponda, eliminar credenciales locales y permitir reconectar. Definir retención del resto de datos.
6. Probar primero con dobles de OAuth y un proveedor falso; después comprobar con usuario de prueba, consentimiento real y un documento no sensible. No presentar la integración como completa hasta que pase esa prueba.

## Casos de verificación

- No hay endpoints de generación accesibles sin sesión; los datos de usuario A no pueden leerse ni modificarse desde la sesión de B.
- `state`, PKCE y nonce (si corresponde) ausentes, caducados, repetidos o incorrectos se rechazan; los destinos de redirección arbitrarios se bloquean.
- Tokens, secretos y datos del documento no aparecen en JSON de sesión, HTML, logs ni trazas de errores.
- Falta de consentimiento, archivo ajeno o no compartido, revocación, token vencido y fallo de renovación muestran una acción clara y no crean PDF incompleto.
- La generación usa solo el token vinculado a la identidad autenticada; se prueba exportación y limpieza con los scopes reales sin modificar la plantilla original.
- Probar actualización concurrente de credenciales si se usa refresh, rotación de clave, cierre de sesión, revocación y reconexión. Confirmar que despliegues múltiples comparten el almacenamiento seguro previsto.

## Fuentes

- [Google: OAuth para aplicaciones web en servidor](https://developers.google.com/identity/protocols/oauth2/web-server)
- [Google: elegir los permisos de Drive](https://developers.google.com/workspace/drive/api/guides/api-specific-auth)
- [Google: buenas prácticas para OAuth](https://developers.google.com/identity/protocols/oauth2/resources/best-practices)
- [Google: elegir modelo de autorización](https://developers.google.com/identity/oauth2/web/guides/choose-authorization-model)
