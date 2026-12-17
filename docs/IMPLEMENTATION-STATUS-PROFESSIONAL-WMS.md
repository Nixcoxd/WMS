# WMS Ranchillo — ejecución de mejoras profesionales

Fecha de inicio: 2026-12-17  
Rama: `feat/wms-professional-operations-20261217`

## Entregas de esta iteración

- Campo de código de artículo con sugerencias nativas basadas en los registros del inventario actual.
- Al seleccionar un SKU ya existente, se completan los datos maestros disponibles en la recepción.
- Los SKU se tratan como texto para conservar ceros iniciales.
- Helpers de catálogo para búsqueda exacta, deduplicación del maestro y validación de descripción.
- Primera base de dominio para correlativos y guías internas de despacho, con validación de líneas y SSCC, cálculo de bultos, cantidades y pesos.
- Pruebas unitarias nuevas para catálogo y guías.
- Workflow de GitHub Actions para ejecutar pruebas, lint y build.
- Corrección del motor de inventario para inicializar colecciones cuando recibe estado vacío.

## Limitaciones todavía abiertas

- El autocompletado se alimenta de filas locales existentes; falta separar formalmente el maestro de productos del saldo por lote/ubicación.
- La aplicación aún persiste en localStorage. No es multiusuario ni transaccional.
- La secuencia SSCC local actual no garantiza unicidad entre dispositivos. El prefijo `00780` sigue pendiente de verificación de autorización GS1; no emitir etiquetas comerciales definitivas hasta confirmar el prefijo.
- El dominio de guía interna existe como base, pero falta integrarlo a la interfaz de despacho, conectar el consumo de stock del muelle, guardar documentos y generar PDF imprimible.
- El traslado a `AND_INSUMOS` sigue siendo un movimiento interno, no despacho final.
- No se ha aplicado ninguna migración a Supabase y no se ha desplegado a Production.

## Siguiente trabajo

1. Separar maestro de artículos, lotes, saldos y unidades logísticas.
2. Implementar SSCC persistente, único y concurrente en backend WMS exclusivo.
3. Completar recepción, putaway, reservas y picking con operaciones consistentes.
4. Implementar confirmación de despacho y guía interna PDF desde el muelle.
5. Completar devoluciones, conteo, auditoría y reportes.
6. Migrar de localStorage a PostgreSQL/Supabase WMS cuando el proyecto independiente esté creado y autorizado.
7. Ejecutar pruebas de integración, build, seguridad y aceptación operativa antes de producción.
