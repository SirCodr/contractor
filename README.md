# Contractor

Base inicial de un producto personal para generar documentos a partir de plantillas de Google Docs y variables globales o locales. El nombre es provisional.

## Estado actual

La interfaz funciona con datos de ejemplo en memoria. **No inicia sesión, no conecta Google Drive, no guarda datos reales y no genera PDF.** La vista previa es ilustrativa. Los módulos de dominio e integración son piezas técnicas aisladas; no existe un flujo de usuario conectado ni credenciales configuradas.

## Desarrollo

Requisitos: Node.js 22.20 o compatible y npm.

```sh
npm install
npm run dev
npm run lint
npm test
npm run build
```

Abre `http://localhost:3000`. Las pruebas son sintéticas y no acceden a Google. Antes de activar el producto real se necesitan autorización de Google, almacenamiento aislado por usuario, unión de las capas y una prueba de extremo a extremo con documentos autorizados. Consulta `.agents/specs/documentos.spec.md` y `docs/plans/documentos.plan.md`.

