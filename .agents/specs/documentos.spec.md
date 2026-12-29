# Plantillas y variables: especificación

## Objetivo

Permitir a una persona autenticar su cuenta Google, vincular documentos Google Docs, configurar variables globales y locales persistentes en Neon y generar un PDF real sin modificar la plantilla original.

## Contrato de comportamiento

- La sesión de la aplicación y los permisos de Google son conceptos distintos. Se informa si falta acceso al documento seleccionado; un enlace o ID por sí solo no lo concede.
- Las plantillas, variables, valores y resultados pertenecen a su usuario. Todas las lecturas y escrituras se comprueban en el servidor.
- Marcadores `{{clave}}` con clave ASCII minúscula y guion bajo, de hasta 64 caracteres. Deben detectarse de forma explícita, admitir ocurrencias repetidas y reportar formatos no compatibles. Cada marcador se vincula a una variable global o local sin colisiones silenciosas.
- Las variables globales se usan en distintas plantillas; las locales pertenecen a una sola. Cambiar el valor para una generación no cambia el valor global guardado. Al modificar el valor global explícitamente, solo afecta futuras generaciones.
- Se exige un valor por marcador antes de generar y se rechazan delimitadores que puedan producir sustitución encadenada. Los cambios de marcadores en Google Docs se notifican y reconcilian antes de generar.
- El PDF se genera desde una copia del documento, se valida y se descarga o almacena según capacidades disponibles. No se escribe la plantilla original. Un resultado histórico, si se conserva, no cambia al modificar valores. La gestión de copias y errores se comunica honestamente.
- Se muestra el PDF real al ofrecer una vista previa final; no se presenta como fiel una vista aproximada. El usuario puede salir y corregir sin perder datos ya guardados.
- Navegación lateral fija en escritorio; en móvil abrir/cerrar mediante menú con navegación accesible y uso por teclado. Mantener contenido utilizable sin desbordamiento y estados vacíos reales.
- Inicio, consentimiento denegado, permisos revocados, documentos inaccesibles, valores inválidos, errores y generación en curso cuentan con mensajes accionables. La sesión y datos sensibles no se exponen a otros usuarios ni a registros.

- Cada acción asíncrona muestra su estado pendiente junto al control, evita envíos repetidos y comunica el resultado mediante un aviso accesible o un error junto al formulario. Guardar y generar muestran sus estados por separado. Los avisos de éxito y error se distinguen visualmente y se pueden cerrar.
- Los avisos temporales se cierran automáticamente y permiten cierre manual. El tiempo se pausa mientras el aviso tiene el foco o el puntero encima.

## Verificación y trazabilidad

Pruebas focalizadas de marcadores, permisos y aislamiento, generación sobre copia y errores; prueba de persistencia con base aislada, pruebas de componentes y navegación móvil y escritorio; prueba real con autorización y documento sintético cuando haya configuración y acceso. Ejecutar lint, pruebas y build; servir build con npm start y comprobarlo. No afirmar que la integración real funciona sin prueba real.

Cambios de comportamiento requieren actualizar este spec y sus pruebas.
