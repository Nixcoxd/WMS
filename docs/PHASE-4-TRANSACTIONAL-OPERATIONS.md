# Fase 4 — Especificación de operaciones transaccionales

Estado: ESPECIFICACIÓN PREVIA; RPC NO IMPLEMENTADAS NI EJECUTADAS.

## Principios comunes
- Una sola transacción PostgreSQL por operación de negocio.
- Validación servidor de usuario Auth, perfil activo, rol, almacén y alcance.
- Bloqueo de saldos afectados con `SELECT ... FOR UPDATE` en orden estable.
- Cantidades positivas y unidades de medida compatibles.
- No permitir stock disponible negativo ni reservas superiores al saldo.
- Cada solicitud mutante requiere `request_id`/clave de idempotencia única por actor y operación.
- Registrar movimiento, líneas y auditoría en la misma transacción.
- Si falla cualquier validación o escritura, rollback completo.
- Nunca borrar movimientos confirmados; corregir mediante operación compensatoria.
- Los valores de saldo se calculan en servidor; el cliente no envía un saldo final arbitrario.

## Contrato mínimo de operaciones

| RPC propuesta | Validaciones clave | Efecto atómico |
|---|---|---|
| receive_stock | rol RECEPTION/SUPERVISOR/ADMIN; producto, lote, destino, cantidad, documento y QA | crea recepción, línea de movimiento, saldo y auditoría |
| transfer_stock | permisos en ambos almacenes; origen y destino válidos; saldo disponible | descuenta origen y suma destino; registra un único traslado |
| reserve_stock | PICK_DISPATCH/SUPERVISOR/ADMIN; saldo disponible; referencia de pedido | crea reserva y aumenta reservado sin alterar total |
| release_reservation | propietario/rol autorizado; reserva activa; unidades liberables | cierra o reduce reserva y libera disponible |
| confirm_pick | tarea abierta; escaneo de SKU/lote/SSCC; cantidad dentro de reserva | registra picking y mueve a zona de staging según política |
| dispatch_stock | autorización de despacho; pedido completo; stock/reserva/SSCC válidos | consume saldo y reserva; registra salida y auditoría |
| register_return | referencia de despacho, cantidad y motivo; estado QA | recibe a cuarentena, no a disponible directamente |
| adjust_stock | supervisor/admin; motivo obligatorio; aprobación cuando aplique | movimiento de ajuste con saldo antes/después |
| confirm_cycle_count | conteo abierto; segundo conteo/aprobación por tolerancia | ajusta por diferencia mediante movimiento auditado |
| reverse_movement | movimiento reversible y no revertido; autorización superior | crea movimiento inverso enlazado al original |

## Protocolo SQL por solicitud
1. Obtener actor desde `auth.uid()`; ignorar cualquier actor enviado por cliente.
2. Validar perfil activo y roles por almacén mediante funciones auxiliares no recursivas.
3. Reclamar clave idempotente con restricción única; si ya existe, devolver el resultado anterior sin repetir efectos.
4. Bloquear registros de saldo y reservas en orden determinista para evitar deadlocks.
5. Verificar estado, saldo, reserva, lote, SSCC, ubicación y reglas de calidad.
6. Insertar encabezado y líneas de movimiento.
7. Aplicar cambios a saldos/reservas con actualización condicional y comprobación de filas afectadas.
8. Insertar evento de auditoría append-only con motivo y valores antes/después.
9. Confirmar la transacción y devolver identificadores y saldos calculados por servidor.

## Concurrencia y recuperación
- Dos solicitudes simultáneas que consumen el mismo saldo deben serializarse mediante bloqueo de filas o actualización condicional.
- Reintentar errores transitorios con la misma clave de idempotencia.
- No reintentar errores de validación sin corregir la solicitud.
- La clave idempotente debe estar asociada a actor, tipo de RPC y payload normalizado; reutilizarla con payload diferente debe producir conflicto.
- Para traslados multi-saldo, ordenar los IDs bloqueados de forma estable.
- No permitir que una caída entre escritura de movimiento y actualización de saldo deje una operación parcial: ambas ocurren en la misma transacción.
- Las notificaciones externas, correo o integración de terceros deben salir mediante patrón outbox después del commit; no dentro de la transacción crítica.

## Pruebas obligatorias
1. Recepción válida y rollback por destino inválido.
2. Traslado entre almacenes con permiso en ambos extremos y denegación si falta uno.
3. Dos despachos concurrentes sobre saldo insuficiente: solo uno puede completar.
4. Reserva concurrente que no excede disponible.
5. Reintento idéntico no duplica movimientos; misma clave con payload distinto falla.
6. Reversión enlaza el movimiento original y no puede ejecutarse dos veces.
7. Ajuste exige motivo, permiso y aprobación de umbral.
8. Conteo no modifica saldo antes de aprobación.
9. Devolución entra a cuarentena hasta liberación de calidad.
10. RLS deniega lectura y escritura fuera del almacén asignado.
11. Fallo simulado en cada paso intermedio produce rollback completo.
12. Auditoría no admite UPDATE/DELETE con roles operativos.

## Bloqueos heredados de Fase 2
El borrador SQL existente aún requiere corregir las políticas con posible recursión en `user_warehouse_roles`, restringir lectura global de SSCC, revisar visibilidad de catálogo sin saldo y diseñar bootstrap seguro del primer ADMIN. No ejecutar el SQL ni desarrollar RPC contra ese borrador hasta cerrar esas revisiones.
