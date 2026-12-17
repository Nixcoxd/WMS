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


## Actualización — 17-12-2026
- Prompt de ejecución ampliado y autorización operativa añadida en `docs/PROMPT-EJECUCION-AGIL-SIN-REPETICIONES-WMS.md` (commit `7baa931ee723dd5f6bc34a4a10b1c87b6c74370d`).
- SHA de aplicación verificado antes de la actualización documental: `1ce0802a0c8f9445e9224e72bede19513a444a2e`.
- GitHub Actions `50093030852`: SUCCESS; instalación, tests unitarios, lint y build completados para ese SHA.
- Vercel deployment `dpl_DSM3gkc9EHCAhShMKPvtnGWhCiQR`: READY, mismo SHA, pero `target=null`; no es un deployment Production confirmado.
- El proyecto Vercel `wms-ranchillo` tiene SSO protection activa para todos salvo dominios personalizados; no se modificó.
- `package-lock.json` no existe en la rama (consulta GitHub 404); lockfile/reproducibilidad sigue pendiente.
- Sin evidencia todavía de auditoría de dependencias, pruebas integrales de pallets multiproducto, picking/reservas/despacho, round-trip de backups/restauración y smoke test de Production.
- Decisión: no promover a Production aún; los gates P1–P5 definidos en el prompt no están acreditados. No se aplicó SQL ni se creó Supabase.


## Lote funcional ejecutado — 17-12-2026
- HEAD de código: `ea1264c64c230e0db29bcfc7f5b3d48bfd888645` (último commit observado en esta actualización; consultar CI/deployment para SHA final).
- Pallets multiproducto: se integró en Picking la creación de una unidad logística compartida a partir de varias líneas seleccionadas (varios SKU/lotes), conservando SKU como texto. La operación exige cantidad física completa y sin reservas por línea; evita dividir silenciosamente una unidad identificada.
- Traslado: se corrigió la conservación del ID de pallet al mover la unidad completa al muelle y se bloquea el traslado parcial de una unidad ya identificada. La fila de origen se elimina solo cuando queda en cero y sin reservas.
- Respaldo: se añadió `lib/backup.mjs` con validación integral de versión, artículos, SKU texto, cantidades, movimientos, guías y emisor antes de modificar el estado. La UI valida primero y aplica después.
- Pruebas nuevas: `scripts/backup.test.mjs` cubre round-trip JSON, ceros iniciales y archivos inválidos. Se corrigió fixture del engine que utilizaba un SSCC numérico de apariencia GS1 por ID interno de prueba.
- Persistencia: continúa en localStorage; las operaciones siguen siendo locales al navegador y no ofrecen concurrencia multiusuario ni atomicidad entre dispositivos.
- CI: no se devolvió aún un workflow run para los commits funcionales al consultar `fetch_commit_workflow_runs`; los deployments automáticos de Vercel asociados a estos commits aparecieron QUEUED. No marcar como probado hasta obtener resultados.
- Seguridad/dependencias: no hay evidencia de `npm audit` ejecutado ni lockfile versionado. Pendiente.
- SQL/RLS: revisión estática inicial. RLS está habilitado sin políticas cliente abiertas; la RPC de despacho está revocada a `public`, `anon` y `authenticated`. La clave de idempotencia se inserta antes de bloquear el saldo, y conflicto concurrente espera el unique constraint; mantener pendiente prueba en PostgreSQL real. Restricción UNIQUE con `logistic_unit_id NULL` permite duplicados por semántica PostgreSQL; evaluar índice `NULLS NOT DISTINCT`/índice parcial en futura migración. SQL no aplicado.
- Production: bloqueado. No hay CI del SHA final, auditoría de dependencias, pruebas funcionales integrales ni smoke test. No promover Preview como si fuera Production.


## Actualización de ejecución rápida — 17-12-2026
- Commit evaluado: `1ffcf59b0c936b93f82f340b2750ed33d571fd7f`.
- GitHub Actions run `50094973830` (#49): SUCCESS. Instalación completada; `npm audit` informó 0 vulnerabilidades (0 low/moderate/high/critical); 27/27 tests aprobados; lint aprobado con 6 warnings existentes; build Next.js 15.5.31 aprobado e incluye verificación de tipos.
- Dependencias: Next.js y eslint-config-next en 15.5.31; SheetJS 0.20.3 desde distribución oficial; override PostCSS 8.5.35. La instalación de CI informó 0 vulnerabilidades.
- Vercel deployment `dpl_uURtFQwupNDhNsh2cCKV386wMMoL`: READY, pero target `preview`; URL `https://wms-ranchillo-f9eqo0hs4-nixco.vercel.app`. No es Production.
- Proyecto Vercel sigue con `live:false`; SSO protection activa. No se cambió SSO ni dominios.
- Falta smoke test HTTP/funcional comprobado contra Preview, pruebas reales de flujos de interfaz y restauración con backup real del usuario. Lockfile reproducible aún no se ha añadido. No existe PostgreSQL/Supabase WMS para probar concurrencia/idempotencia real.
- Decisión: NO promover a Production todavía. Aunque CI y auditoría están verdes, no se acreditaron los gates operativos/smoke test exigidos por la autorización. La persistencia sigue siendo localStorage y no multiusuario/transaccional.


## Continuidad técnica — 17-12-2026 (validación del motor logístico)

- HEAD de aplicación validado: `57c57180e002daf62581b0c421ebdd5b5f1a0fb4`.
- Motor de dominio: `lib/wms-engine.mjs` ahora bloquea traslado parcial y despacho parcial de una unidad logística identificada (`sscc` no vacío). La regla está en el dominio y no depende únicamente de la interfaz.
- Idempotencia: una clave repetida para la misma operación devuelve el resultado previo; si se intenta reutilizar para otro tipo de operación, se rechaza explícitamente.
- Pruebas añadidas: protección de unidades logísticas y reutilización cruzada de claves. Los fixtures de movimientos parciales ahora distinguen stock sin unidad logística identificada.
- GitHub Actions run `50106629476` (#73), SHA exacto `57c5718`: SUCCESS. Instalación limpia: SUCCESS; auditoría: 0 vulnerabilidades; pruebas: 33/33 PASS; lint: SUCCESS; build Next.js/type-check: SUCCESS.
- Vercel Preview deployment `dpl_D7WD3CgVuNREtQMEHgtef38f82NY`: READY para el mismo SHA, URL `https://wms-ranchillo-qkh91c69g-nixco.vercel.app`. Target de Vercel: preview (no Production).
- Smoke test de navegación/operación no acreditado: el navegador de validación externo no pudo acceder al deployment. No se cambió la protección SSO ni se generó bypass.
- Production sigue intacto: deployment `dpl_5neUM9xVwQLFh1tmoVFu4XiZixbe`, SHA `30a85b77ddafc2f77a9c7dba54f314c6a9925c1b`, estado READY.
- Persistencia sigue siendo localStorage en la UI. Los handlers de interfaz aún no delegan las operaciones al motor puro; por tanto, los invariantes del motor están probados unitariamente, pero no acreditados como enforcement transaccional de UI ni multiusuario.
- No se creó ni conectó Supabase y no se aplicó SQL. La migración permanece como diseño no aplicado; no hay prueba de concurrencia real en PostgreSQL.
- Pendientes con evidencia: (1) integrar handlers UI con un servicio de operaciones único que persista el estado devuelto por el motor; (2) mantener trazabilidad/auditoría en cada operación de UI; (3) smoke tests de navegador con sesión autorizada sin alterar SSO; (4) pruebas E2E de recepción→traslado→picking→despacho y backup/restauración; (5) completar las RPC transaccionales y el modelo RBAC cuando se autorice crear/conectar el proyecto Supabase; (6) recién entonces reevaluar Production.
- Decisión: NO promover a Production. Aunque CI y Preview están verdes para el SHA de la rama, la UI sigue siendo local y el smoke test no está acreditado.