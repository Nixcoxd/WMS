# WMS RANCHILLO — migración independiente

Aplicación local Next.js App Router para migrar el sistema WMS fuente. El proyecto está aislado: no está conectado a repositorios, bases de datos o despliegues externos.

## Ejecutar localmente

```bash
npm install
npm run dev
```

Abrir `http://localhost:3000`.

## Funciones migradas en esta iteración

- Dashboard y maestro de inventario de 19 campos.
- Almacenes `INSUMOS` (racks) y `and insumos` (muelle de recepción/despacho).
- Recepción, traslados, picking local y conteo cíclico.
- Importación Excel/CSV con encabezados normalizados y descarte de filas inválidas/duplicadas dentro del archivo.
- SSCC de 18 dígitos con validación GS1 y generación usando el prefijo heredado `00780` (requiere validar la asignación GS1 antes de producción).
- Vista de impresión, exportación EPL multiartículo por SSCC, CSV, respaldo y restauración JSON.
- HTML original conservado en `public/legacy/index.html`.

La migración funcional todavía no está completa: ver `docs/MIGRATION.md` para los módulos pendientes.

## Pruebas

```bash
npm test
npm run build
```

Las pruebas unitarias del dominio están en `scripts/domain.test.mjs`. En esta entrega pasan 6/6. La compilación Next.js queda pendiente de ejecutar con dependencias instaladas.

## Backend e infraestructura

`docs/backend-schema-draft.sql` es un borrador local no aplicado. Incluye tablas, RLS, auditoría y RPC transaccionales. No se creó ningún proyecto Supabase, repositorio GitHub ni proyecto Vercel. La solicitud de infraestructura está preparada en `docs/INFRASTRUCTURE-APPROVAL.md`, pero no autoriza su creación.

**No usar todavía para registrar inventario productivo:** `localStorage` es local al navegador, no multiusuario ni transaccional. Primero completar backend, pruebas de permisos, validación de datos y pruebas físicas con impresora/archivos reales.
