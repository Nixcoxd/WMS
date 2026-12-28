# WMS Ranchillo — continuidad operacional y recuperación

Estado: controles parciales implementados; continuidad empresarial completa todavía no certificada. No se habilitan escrituras offline ni se despliega Production con este cambio.

## Alcance y aislamiento

- Repositorio: `Nixcoxd/WMS`.
- Supabase exclusivo WMS: `nvsfaajadynyefzbhnss`, región `us-east-1`.
- No usar ni modificar proyectos, secretos, repositorios o despliegues de Vicetagram.
- SAP Business One se integra después mediante un conector independiente; nunca desde el cliente móvil.

## Estado verificado el 2026-12-28

- Proyecto Supabase WMS responde como `ACTIVE_HEALTHY`, PostgreSQL 17.
- Migraciones registradas tras la corrección de permisos: 37.
- Inventario actual consultado: 324 filas; auditoría actual: 42 filas.
- Hay 1 snapshot lógico interno en el esquema privado `wms_safety_backups.snapshots`, marcado `verified=true`, con etiqueta `pre_reallocation_migration_20261223`, creado el 2026-12-23. **No es un respaldo actualizado a hoy**: sus conteos guardados reflejan 25 filas de auditoría, frente a 42 actuales. No se ejecutó restauración de prueba.
- Tabla `public.wms_order_picking_allocations`: RLS habilitado y cero políticas directas. Se mantiene cerrada a acceso directo por Data API; las operaciones previstas pasan por RPC autorizadas. El aviso del asesor es informativo y no se debe “resolver” abriendo lectura/escritura general.
- Se corrigieron los permisos de las tres RPC que el asesor detectó como ejecutables por `anon`: `wms_assign_order_picker`, `wms_report_picking_incident` y `wms_resolve_picking_incident`. Se revocó ejecución a `PUBLIC` y `anon`, manteniéndola para `authenticated` y `service_role`. Las tres funciones comprueban `auth.uid()` y permisos WMS internamente.
- El asesor ya no muestra hallazgos de funciones SECURITY DEFINER ejecutables por `anon`. Permanece el aviso sobre 25 RPC SECURITY DEFINER accesibles a `authenticated`; no se revocaron en bloque porque incluyen operaciones legítimas y requieren auditoría individual de guardas, permisos y llamadas desde la aplicación.
- El aviso de protección contra contraseñas filtradas sigue pendiente. Supabase indica que la protección HaveIBeenPwned está disponible en planes Pro o superiores. Si el proyecto está en Free, no se puede activar sin cambiar de plan; se deben aplicar las medidas gratuitas de longitud y complejidad de contraseña.
- El endpoint `/api/health` se corrigió para devolver no saludable ante 401/403, esquema ausente, rate limit, errores 5xx o fallos de red; no debe confundir autenticación fallida con base disponible.

## Arquitectura objetivo

1. **Persistencia central**: PostgreSQL/Supabase WMS como fuente operativa compartida; nada de inventario maestro únicamente en memoria o localStorage.
2. **Transacciones**: recepciones, movimientos, reservas, picking y despacho se confirman en el servidor mediante RPC transaccionales; idempotency key por operación y restricciones únicas.
3. **Offline seguro**: el dispositivo guarda una cola local de intenciones con UUID, usuario, dispositivo, hora, versión esperada y payload validado. No publica stock disponible ni confirma despacho mientras no exista respuesta del servidor. Al reconectar, sincroniza en orden, deduplica por UUID, detecta conflictos y exige revisión humana cuando cambió el stock o la ubicación.
4. **Integridad**: audit log append-only, actor, timestamps de servidor, estado anterior/nuevo, referencia de documento y resultado. Ajustes sensibles requieren permiso y motivo.
5. **Recuperación**: mantener el snapshot lógico privado como respaldo de referencia, generar exportaciones nuevas cifradas a destino independiente y comprobar restauración aislada. No considerar suficiente un snapshot viejo ni metadata sin prueba de recuperación.
6. **Resiliencia**: timeouts, reintentos con backoff y jitter solo para operaciones idempotentes, circuit breaker para SAP, colas de integración y reconciliación.
7. **Observabilidad**: health/readiness separados, métricas de errores, latencia, sincronizaciones pendientes, antigüedad del último backup verificado y alertas.
8. **Seguridad**: RLS por rol/alcance, MFA para administradores cuando sea posible, secretos solo servidor, principio de mínimo privilegio y revisión de todas las funciones SECURITY DEFINER.
9. **SAP Business One**: conector servidor-a-servidor con Service Layer; SAP conserva documentos/maestros acordados y WMS conserva ubicación física/SSCC. Outbox/inbox con correlación e idempotencia. La IA solo propone y consulta inicialmente; nunca escribe sin autorización explícita.

## Política de operación degradada

- **Sin internet**: permitir escaneo y captura local de borradores/observaciones. Bloquear confirmación de recepción, movimiento, reserva y despacho que afecte stock global hasta reconciliar con servidor.
- **SAP fuera de servicio**: WMS puede seguir con tareas físicas ya autorizadas si la política operativa lo permite; marcar transacciones ERP como pendientes y no duplicarlas al reintentar.
- **Supabase fuera de servicio**: detener escrituras confirmadas; mantener cola local pendiente y mostrar estado de contingencia.
- **Dispositivo perdido**: revocar sesión, invalidar dispositivo y eliminar la cola local si la política MDM lo permite.

## Objetivos propuestos, todavía no medidos

- RPO objetivo: hasta 5 minutos, sujeto al plan real de backup/PITR y a pruebas.
- RTO objetivo: 60 minutos, sujeto a infraestructura, personal y simulacros.
- Disponibilidad objetivo inicial: 99,9% mensual, no garantizada ni medida.
- No publicar estos objetivos como SLA hasta contar con métricas de 30–90 días y ejercicios de recuperación satisfactorios.

## Plan por etapas y puertas de seguridad

### P0 — Proteger datos y cerrar exposición
- [x] Restringir las tres RPC de picking para que no las ejecute `anon`.
- [x] Mantener la tabla de asignaciones cerrada por RLS sin políticas directas.
- [x] Corregir el health check para fallar cerrado.
- [ ] Auditar individualmente las 25 RPC SECURITY DEFINER restantes y probar las funciones desde cuentas con roles diferentes.
- [ ] Activar protección de contraseñas filtradas si el plan lo permite; si es Free, fijar mínimo de 8 caracteres y requisitos robustos disponibles.

### P1 — Recuperación y observabilidad
- [ ] Crear un respaldo lógico nuevo, cifrado y fuera del proyecto; el snapshot existente es del 23 de diciembre y está desactualizado.
- [ ] Restaurar en entorno aislado y comparar conteos, claves y saldos.
- [ ] Alertas de health, Auth, Postgres, API y errores de sincronización.

### P2 — Offline transaccional seguro
- [ ] Diseñar esquema de cola local, idempotencia, conflictos y reintentos.
- [ ] Pruebas de pérdida de red durante recepción, movimiento, picking y despacho.
- No activar escrituras offline sobre stock hasta superar pruebas de concurrencia y reconciliación.

### P3 — Alta disponibilidad y SAP
- [ ] Revisar límites/plan del proveedor, redundancia de red y energía de bodega.
- [ ] Conector SAP Business One con cola durable y conciliación.
- [ ] Simulacros de caída y recuperación trimestrales.

## Criterios de aceptación

- Ninguna operación duplicada después de reintentos.
- Ningún despacho confirmado sin reserva y validación vigente.
- Cero pérdida de operaciones confirmadas después de restauración probada.
- Cola offline visible, auditable y reconciliable.
- Alertas verificadas mediante simulación.
- Restauración cronometrada dentro del RTO acordado.
- Comparación de stock por SKU, lote, ubicación y SSCC sin diferencias inexplicadas.
