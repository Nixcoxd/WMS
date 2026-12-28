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
- Se generó un snapshot lógico nuevo en `wms_safety_backups.snapshots`, etiqueta `enterprise_protection_20261228`, ID `bfed55c4-1e32-42d4-8a41-c7af887be960`. Se verificó que las 21 colecciones del payload coinciden con sus conteos registrados y con los conteos vivos en el momento de captura: 324 filas de inventario, 42 de auditoría y 356 movimientos. `verified=true` confirma esa comprobación de conteos, **no una restauración de prueba ni una copia fuera del proyecto**. Se conserva además el snapshot anterior del 23 de diciembre. En la consulta de seguimiento del 28 de diciembre, el payload ocupa 216.273 bytes y conserva los conteos de las 21 colecciones (entre ellas 1.203 ubicaciones, 324 unidades logísticas, 178 productos y 356 movimientos).
- Tabla `public.wms_order_picking_allocations`: RLS habilitado y cero políticas directas. Se mantiene cerrada a acceso directo por Data API; las operaciones previstas pasan por RPC autorizadas. El aviso del asesor es informativo y no se debe “resolver” abriendo lectura/escritura general.
- Se aplicó y registró la migración `20261228043313_restrict_picking_definer_functions_to_authenticated` en Supabase y se añadió su archivo SQL al repositorio. Se corrigieron los permisos de las tres RPC que el asesor detectó como ejecutables por `anon`: `wms_assign_order_picker`, `wms_report_picking_incident` y `wms_resolve_picking_incident`. Se revocó ejecución a `PUBLIC` y `anon`, manteniéndola para `authenticated` y `service_role`. Las tres funciones comprueban `auth.uid()` y permisos WMS internamente.
- El asesor ya no muestra hallazgos de funciones SECURITY DEFINER ejecutables por `anon`. Permanece el aviso sobre 25 RPC SECURITY DEFINER accesibles a `authenticated`; no se revocaron en bloque porque incluyen operaciones legítimas y requieren auditoría individual de guardas, permisos y llamadas desde la aplicación.
- Revisión de permisos efectiva: las 25 funciones marcadas tienen `EXECUTE` para `authenticated` y ninguna tiene `EXECUTE` para `anon`. Se inspeccionaron las funciones de autorización compartidas: `wms_has_permission` obtiene el perfil mediante `auth.uid()`, y `wms_require_permission` deniega cuando ese permiso no está activo. Varias funciones delegan la validación de identidad en estos helpers, por lo que la ausencia de una llamada literal a `auth.uid()` en el cuerpo no significa por sí sola ausencia de autenticación. Aun así, queda pendiente una batería de pruebas negativas por función y rol; el warning del asesor sigue vigente.
- El aviso de protección contra contraseñas filtradas sigue pendiente. Supabase indica que la protección HaveIBeenPwned está disponible en planes Pro o superiores. Si el proyecto está en Free, no se puede activar sin cambiar de plan; se deben aplicar las medidas gratuitas de longitud y complejidad de contraseña.
- El endpoint `/api/health` se corrigió para devolver no saludable ante 401/403, esquema ausente, rate limit, errores 5xx o fallos de red; no debe confundir autenticación fallida con base disponible.


- La organización Supabase WMS sigue `ACTIVE_HEALTHY`; no hay ramas de desarrollo Supabase creadas. No se crea una rama de pago para restauración sin revisar el costo primero.
- Se buscó destino externo conectado: Google Drive no está disponible por política de administración; Dropbox no quedó conectado. Box está disponible para conectar, pero hasta completar esa conexión no existe un destino externo al que exportar el snapshot. No se ha transferido información fuera del proyecto.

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
- [ ] Exportar el snapshot actual cifrado a un destino independiente; el snapshot actual vive dentro del mismo proyecto y no sustituye un respaldo externo.
- [ ] Restaurar en entorno aislado y comparar conteos, claves y saldos; aún no se ha ejecutado esta prueba.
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
