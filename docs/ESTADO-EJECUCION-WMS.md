# Registro de ejecución — WMS Ranchillo

## Último ciclo
- Rama: `feat/wms-professional-operations-20261217`
- SHA base verificado: `b87d5f53cc7323be63928274adfd1ed879cf6a42`
- Prompt de ejecución ágil: `docs/PROMPT-EJECUCION-AGIL-SIN-REPETICIONES-WMS.md`
- Alcance: solo `Nixcoxd/WMS`. Vicetagram fuera de alcance.

## Estado comprobado en este ciclo
| Área | Estado | Evidencia |
|---|---|---|
| CI / lint / tests / build | EN EJECUCIÓN | Workflow run `50077793391`, SHA `b87d5f5`; instalación de dependencias en curso al consultar |
| Tipado DispatchGuide | CORREGIDO, AÚN SIN GATE VERDE | `components/WmsApp.tsx` deriva el tipo con `ReturnType<typeof createDispatchGuide>` |
| Helper pallet multi-SKU | IMPLEMENTADO, NO INTEGRADO EN UI | `lib/logistic-units.mjs`; `scripts/logistic-unit-contents.test.mjs` |
| Picking / reservas / despacho | PARCIAL | Helpers de dominio existen; la UI mantiene estado local y el despacho actual asigna UL al faltar identificador |
| Backups / restauración / importación | PARCIAL, SIN PRUEBAS ROUND-TRIP CONFIRMADAS | UI en `components/WmsApp.tsx`; restauración muta estado tras parseo básico |
| Dependencias | PENDIENTE DE AUDITORÍA | `package.json` usa Next 15.5.29, React 19.2.3, xlsx 0.18.5; `package-lock.json` no existe en la rama |
| SQL / RLS | PREPARADO, NO APLICADO | `supabase/migrations/202612170001_wms_core.sql` |
| Production | BLOQUEADO | No hay gate verde del SHA actual ni verificación integral operativa |

## Observaciones que evitan retrabajo
- No volver a crear el helper multi-SKU ni su test: existen; falta integrarlos a una operación real de pallets.
- No volver a corregir el alias DispatchGuide: ya deriva del helper de dominio.
- El workflow ejecuta `npm install`, no `npm ci`; no hay lockfile versionado. Esto debe resolverse como tarea prioritaria de reproducibilidad.
- La UI persiste en localStorage; no es multiusuario ni transaccional.
- El flujo de despacho actual crea una unidad logística nueva por cada fila seleccionada que no tenga WMS-UL. No cumple todavía el requisito de pallet multiproducto compartido.
- No aplicar migraciones SQL ni crear Supabase.
- No desplegar hasta que el mismo SHA pase todos los gates y smoke tests.

## Siguiente lote
1. Obtener resultado del workflow `50077793391` para SHA `b87d5f53`.
2. Resolver lockfile/reproducibilidad y auditoría de dependencias en entorno ejecutable.
3. Integrar el pallet compartido en recepción/traslado/picking/despacho sin inferir que filas distintas pertenecen al mismo pallet si no existe una asignación explícita.
4. Añadir pruebas de restauración segura y round-trip de backups.
5. Revisión SQL/RLS; solo documentar.
6. Production solo después de aprobar los gates.

## Historial
- `b87d5f53`: se añadió el protocolo anti-repetición y de ejecución por lotes.
