# WMS Ranchillo — continuidad operacional y recuperación

Estado: diseño de protección empresarial; este documento distingue controles ya observados de tareas pendientes. No habilita escrituras offline ni cambia infraestructura productiva.

## Alcance y aislamiento

- Repositorio: `Nixcoxd/WMS`.
- Supabase exclusivo WMS: `nvsfaajadynyefzbhnss`, región `us-east-1`.
- No usar ni modificar proyectos, secretos, repositorios o despliegues de Vicetagram.
- SAP Business One se integra después mediante un conector independiente; nunca desde el cliente móvil.

## Estado verificado el 2026-12-28

- Proyecto Supabase WMS responde como `ACTIVE_HEALTHY`.
- Migraciones registradas en el proyecto: 36.
- Inventario en base de datos: 324 filas.
- Auditoría: 42 filas.
- 22 tablas públicas con RLS y 21 políticas públicas registradas.
- Hay controles SQL de stock, reservas, despacho, recepción, permisos y operaciones transaccionales.
- No se encontró una tabla pública cuyo nombre incluya `backup`; no se debe afirmar que existe un backup operacional restaurable.
- Los asesores de seguridad reportan: una tabla RLS sin política (`wms_order_picking_allocations`), tres funciones SECURITY DEFINER ejecutables por anon y múltiples funciones SECURITY DEFINER ejecutables por authenticated. Deben revisarse función por función antes de cambiar grants; no revocar indiscriminadamente porque podría romper operaciones autorizadas.
- La protección de contraseñas filtradas de Auth aparece desactivada.
- El endpoint anterior de health consideraba 401/403 como base de datos disponible. Se corrigió para fallar cerrado y devolver 503 cuando la autenticación o el servicio no están listos.

## Arquitectura objetivo

1. **Persistencia central**: PostgreSQL/Supabase WMS como fuente operativa compartida; nada de inventario maestro únicamente en memoria o localStorage.
2. **Transacciones**: recepciones, movimientos, reservas, picking y despacho se confirman en el servidor mediante RPC transaccionales; idempotency key por operación y restricciones únicas.
3. **Offline seguro**: el dispositivo guarda una cola local de *intenciones* con UUID, usuario, dispositivo, hora, versión esperada y payload validado. No publica stock disponible ni confirma despacho mientras no exista respuesta del servidor. Al reconectar, sincroniza en orden, deduplica por UUID, detecta conflictos y exige revisión humana cuando cambió el stock o la ubicación.
4. **Integridad**: append-only audit log, actor, timestamps de servidor, estado anterior/nuevo, referencia de documento y resultado. Ajustes sensibles requieren permiso y motivo.
5. **Recuperación**: backups automáticos administrados por proveedor más exportación lógica cifrada a un destino independiente; retención definida, claves separadas y pruebas documentadas de restauración. Un backup no se considera válido hasta restaurarlo en entorno aislado y comparar conteos, claves y saldos.
6. **Resiliencia**: timeouts, reintentos con backoff y jitter solo para operaciones idempotentes, circuit breaker para SAP, colas de integración y reconciliación.
7. **Observabilidad**: health/readiness separados, métricas de errores, latencia, sincronizaciones pendientes, antigüedad del último backup verificado y alertas.
8. **Seguridad**: RLS por rol/alcance, MFA para administradores cuando sea posible, secretos solo servidor, principio de mínimo privilegio y revisión de todas las funciones SECURITY DEFINER.
9. **SAP Business One**: conector servidor-a-servidor con Service Layer; SAP conserva documentos/maestros acordados y WMS conserva ubicación física/SSCC. Outbox/inbox con correlación e idempotencia. La IA solo propone y consulta inicialmente; nunca escribe sin autorización explícita.

## Política de operación degradada

- **Sin internet**: permitir escaneo y captura local de borradores/observaciones. Bloquear confirmación de recepción, movimiento, reserva y despacho que afecte stock global hasta reconciliar con servidor.
- **SAP fuera de servicio**: WMS puede seguir con tareas físicas ya autorizadas si la política operativa lo permite; marcar transacciones ERP como pendientes y no duplicarlas al reintentar.
- **Supabase fuera de servicio**: detener escrituras confirmadas; mantener cola local pendiente y mostrar estado de contingencia.
- **Dispositivo perdido**: revocar sesión, invalidar dispositivo y eliminar la cola local si la política MDM lo permite.

## Objetivos de recuperación propuestos (no medidos)

- RPO objetivo: hasta 5 minutos, sujeto al plan real de backup/PITR contratado y a pruebas.
- RTO objetivo: 60 minutos, sujeto a infraestructura, personal y simulacros.
- Disponibilidad objetivo inicial: 99,9% mensual, no garantizada ni medida.
- Estos objetivos no se deben publicar como SLA hasta contar con métricas de 30–90 días y ejercicios de recuperación satisfactorios.

## Plan de ejecución con puertas de seguridad

### P0 — Proteger datos y cerrar exposición
- Exportar y verificar respaldo antes de cualquier migración.
- Revisar los hallazgos del asesor de seguridad; corregir tabla sin política y grants de funciones individualmente.
- Activar protección de contraseñas filtradas si la configuración y política de autenticación lo permiten.
- Confirmar que todas las tablas expuestas tienen RLS y políticas correctas.

### P1 — Recuperación y observabilidad
- Implementar backup externo cifrado y retención; documentar restauración en proyecto/entorno aislado.
- Alertas de health, Auth, Postgres, API y errores de sincronización.
- Ejecutar restauración y reconciliar inventario, ubicaciones, SSCC, órdenes y auditoría.

### P2 — Offline transaccional seguro
- Diseñar esquema de cola local, idempotencia, conflictos y reintentos.
- Pruebas de pérdida de red durante recepción, movimiento, picking y despacho.
- No activar escrituras offline sobre stock hasta superar pruebas de concurrencia y reconciliación.

### P3 — Alta disponibilidad y SAP
- Revisar límites/plan del proveedor, redundancia de red y energía de bodega.
- Conector SAP Business One con cola durable y conciliación.
- Simulacros de caída y recuperación trimestrales.

## Criterios de aceptación

- Ninguna operación duplicada después de reintentos.
- Ningún despacho confirmado sin reserva/validación vigente.
- Cero pérdida de operaciones ya confirmadas después de restauración probada.
- Cola offline visible, auditable y reconciliable.
- Alertas verificadas mediante simulación.
- Restauración cronometrada dentro del RTO acordado.
- Comparación de stock por SKU/lote/ubicación/SSCC sin diferencias inexplicadas.
