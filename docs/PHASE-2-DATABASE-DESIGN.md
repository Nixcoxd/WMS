# Fase 2 — Diseño de datos y controles de WMS RANCHILLO

Estado: BORRADOR TÉCNICO, NO APLICADO (3 de diciembre de 2026).
Este trabajo solo agrega documentación al repositorio. No crea proyectos, conecta Supabase,
ejecuta SQL, importa inventario ni cambia datos reales.

## Modelo propuesto
- Identidad: Supabase Auth gestiona credenciales; user_profiles guarda datos laborales mínimos y estado activo, nunca contraseñas.
- Roles por almacén: user_warehouse_roles permite permisos diferentes por almacén. Roles: ADMIN, SUPERVISOR, RECEPTION, WAREHOUSE_OPERATOR, PICK_DISPATCH y AUDITOR.
- Catálogo: products identifica por SKU textual y preserva ceros iniciales; lots separa lotes y fechas.
- Unidades logísticas: license_plates conserva SSCC y relación padre.
- Ubicaciones: locations aplica Pasillo-Columna-Nivel y se vincula al almacén.
- Existencias: inventory_balances separa SKU, lote, almacén, ubicación y SSCC. Disponible se calcula como total menos reservado.
- Reservas: stock_reservations registra compromisos de unidades.
- Kardex: stock_movements y stock_movement_lines guardan quién, cuándo, tipo, origen, destino, cantidad y referencia.
- Auditoría: audit_events es append-only; trigger rechaza UPDATE y DELETE.

## Transacciones obligatorias
Cada operación se ejecutará en una única transacción PostgreSQL:
1. Validar sesión Auth y perfil activo.
2. Comprobar rol en almacén origen/destino y permiso para el tipo de operación.
3. Bloquear saldos con SELECT FOR UPDATE en orden estable.
4. Validar cantidad positiva, stock disponible, lotes, SSCC y ubicaciones.
5. Crear encabezado y líneas de movimiento.
6. Actualizar saldo y reservas dentro de la misma transacción.
7. Insertar auditoría con actor, motivo, referencia y valores antes/después.
8. Ante error, rollback completo. request_id/idempotency key evita duplicados por reintentos.

RPCs requeridas: receive_stock, transfer_stock, reserve_stock, release_reservation,
confirm_pick, dispatch_stock, register_return, adjust_stock, confirm_cycle_count y
reverse_movement. Las correcciones generan movimientos compensatorios; nunca borran el kardex.

## Matriz preliminar de permisos
| Rol | Recepción | Traslados | Reservas/Picking | Despacho | Ajustes | Auditoría |
|---|---|---|---|---|---|---|
| ADMIN | Sí | Sí | Sí | Sí | Sí | Sí |
| SUPERVISOR | Aprobar | Sí | Sí | Aprobar | Aprobar | Sí |
| RECEPTION | Sí | Limitado | No | No | No | Propios |
| WAREHOUSE_OPERATOR | No | Sí | No | No | No | Propios |
| PICK_DISPATCH | No | A muelle | Sí | Sí | No | Propios |
| AUDITOR | No | No | No | No | No | Lectura |

La matriz debe validarse con los responsables operativos antes de implementar.

## Reglas de integridad y migración
- SKU y códigos son texto para preservar ceros iniciales.
- No fusionar por descripción. Conciliar por SKU, lote, ubicación, almacén y SSCC cuando corresponda.
- Los registros SIN CODIGO requieren conciliación humana; no inventar SKU ni fusionar productos distintos.
- La importación tendrá vista previa, errores/duplicados y confirmación explícita.
- Comparar conteos, unidades, reservas, disponible, kg netos/brutos y filas rechazadas.
- INSUMOS y and insumos solo se crearán como almacenes después de autorizar infraestructura.
- Prefijo SSCC 00780 no se considera autorizado hasta verificar asignación GS1.

## Revisión pendiente antes de producción
1. Ejecutar el borrador en PostgreSQL efímero, nunca en producción.
2. Probar RLS con cada rol, usuarios sin asignación y cuentas desactivadas.
3. Completar RPC y pruebas de concurrencia, rollback, idempotencia y reversión.
4. Verificar dígito GS1, unicidad SSCC y jerarquía padre/hijo.
5. Completar QA, putaway, picking, despacho, devoluciones y conteo.
6. Definir retención, backup/restore y monitoreo.
7. Obtener aprobación operativa y de seguridad.

El SQL es una base de diseño, no una migración lista para ejecutar. Sus políticas deben revisarse
con pruebas adversariales; no aplicar ni desplegar en esta fase.
