# WMS RANCHILLO — FASE MULTIUSUARIO, AUTENTICACIÓN Y AUDITORÍA

**Estado:** diseño funcional aprobado para implementación; backend aún no conectado.
**Referencia:** capacidades operativas públicas de INNVITA WMS, adaptadas a procesos propios de Ranchillo.
**Repositorio:** Nixcoxd/WMS.
**Rama de trabajo:** feat/wms-innvita-multiuser-audit-20261203.

## Estado técnico verificado
La aplicación actual es Next.js 15.5.7 + React 19.1.1. El componente principal `components/WmsApp.tsx` persiste stock y movimientos en `localStorage` bajo `wms-ranchillo-next-v1`. No existe inicio de sesión, control de roles ni persistencia compartida. Los movimientos actuales guardan tipo, fecha, SKU, cantidad, origen, destino y detalle, pero no identidad autenticada ni auditoría inmutable.

## Objetivo de esta fase
Pasar de una aplicación local a un WMS multiusuario con identidad individual, permisos por almacén y registro de auditoría inmutable y transaccional.

## Diseño funcional
### Identidad
- Supabase Auth como proveedor de identidad.
- Alta solo por invitación administrativa, salvo configuración posterior.
- Correo/contraseña, recuperación de contraseña y cierre de sesión.
- Perfil ligado a `auth.users.id`.
- Estado activo/inactivo y último acceso.
- Nunca almacenar contraseñas propias ni usar cuentas compartidas.

### Roles
- ADMIN
- SUPERVISOR
- RECEPCION
- OPERADOR_BODEGA
- PICKING_DESPACHO
- CONTROL_CALIDAD
- AUDITOR

Asignación por almacén mediante relación usuario-rol-almacén. Auditoría de cambios de permisos. Los roles no se validan solo en React: todas las operaciones y lecturas sensibles deben protegerse en PostgreSQL/RLS.

### Modelo de datos previsto
- profiles: perfil operativo de usuario, FK a auth.users.
- warehouses: INSUMOS y and insumos.
- locations: ubicaciones validadas por almacén.
- roles / permissions / user_warehouse_roles.
- products: catálogo independiente del saldo.
- lots: lote, fechas y atributos de trazabilidad.
- handling_units: SSCC, SSCC padre, estado y contenido.
- inventory_balances: saldo por producto/lote/ubicación/estado.
- reservations: reservas y liberaciones.
- operations: encabezado transaccional de cada operación.
- inventory_movements: ledger de entradas/salidas/transferencias/ajustes.
- audit_events: eventos append-only con actor autenticado y contexto.
- documents: referencias a recepciones, órdenes, despachos y devoluciones.
- import_batches / import_rows: manifiesto y trazabilidad de migración.

### Registro mínimo por operación
- actor_user_id desde auth.uid(), snapshot de nombre/correo, rol y almacén.
- timestamp UTC generado en servidor.
- operation_id, event_id e idempotency_key.
- tipo, estado, SKU, lote, SSCC, unidad y cantidad.
- origen/destino de almacén y ubicación.
- saldo anterior/posterior.
- documento, motivo, observación y referencia a reversa.
- resultado y correlación.

### Integridad
- Toda modificación de saldo ocurre dentro de una transacción PostgreSQL.
- El evento de movimiento y auditoría se insertan en esa misma transacción.
- Si falla auditoría, rollback de la operación.
- Bloqueos de fila y restricciones para evitar saldo negativo y carreras.
- Idempotencia para evitar doble envío por reintentos.
- Ledger sin UPDATE/DELETE para roles de aplicación.
- Reversas mediante eventos compensatorios; jamás borrar historia.

## Dependencias y bloqueo externo
La conexión Supabase disponible actualmente solo muestra una organización llamada **Vicetagram**. Está prohibido usarla para WMS. Por lo tanto, no se ha creado ni seleccionado una organización/proyecto Supabase independiente para Ranchillo. No se debe desplegar un login ficticio o conectar el sistema a Vicetagram.

Para activar el backend real, primero debe estar disponible una organización independiente **WMS Ranchillo** y un proyecto Supabase dedicado. Una vez accesible:
1. verificar organización y proyecto;
2. consultar y comunicar costos de creación;
3. obtener aprobación del costo si corresponde;
4. crear proyecto en región elegida;
5. esperar estado ACTIVE_HEALTHY;
6. configurar Auth, schema, RLS, funciones transaccionales y storage;
7. generar tipos y ejecutar pruebas de seguridad.

## Migración de datos
La información local no se convierte automáticamente. Antes de migrar:
1. respaldar localStorage JSON y archivo fuente Excel;
2. identificar cada fila y preservar códigos como texto;
3. cargar a staging;
4. validar y conciliar cantidades por SKU/lote/ubicación/almacén;
5. emitir reporte de errores y duplicados sin deduplicación automática;
6. aprobación del usuario;
7. importación transaccional y comparación final.

## Criterios de aceptación
- Usuarios individuales y roles comprobados en servidor.
- RLS impide lecturas/escrituras fuera del almacén autorizado.
- Cada operación registra actor real, hora, contexto, cantidades y origen/destino.
- Historial no modificable por usuarios operativos.
- Dos sesiones simultáneas comparten saldos confirmados.
- No hay operaciones parciales ni movimientos duplicados.
- Tests positivos y negativos por rol.
- Migración conciliada con manifiesto y respaldo.
- Preview probado antes de Production.

## Lo que NO se ha ejecutado todavía
No se han creado usuarios reales, proyecto Supabase, tablas, políticas RLS, funciones RPC, ni migración de stock. Este documento es el contrato técnico y el plan de implementación, no una afirmación de que el backend esté operativo.
