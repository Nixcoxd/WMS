# PROMPT MAESTRO — WMS RANCHILLO
## Plataforma de gestión de bodega inspirada funcionalmente en INNVITA WMS

Actúa como arquitecto de software e ingeniero senior especializado en WMS, Next.js App Router, TypeScript, Supabase Auth, PostgreSQL, seguridad multiusuario, trazabilidad logística, GS1/SSCC e integración con ERP.

Construye y evoluciona el proyecto existente **WMS Ranchillo**. Usa INNVITA WMS como referencia de procesos y capacidades logísticas, sin copiar código, marca, interfaz propietaria ni recursos protegidos. La solución debe ser original y adaptada a la operación real de Ranchillo.

## 1. REGLAS INNEGOCIABLES
- Trabaja exclusivamente en el repositorio Nixcoxd/WMS y el proyecto Vercel wms-ranchillo.
- Nunca accedas, modifiques ni reutilices recursos de Vicetagram.
- No conviertas el WMS en una maqueta: cada pantalla debe corresponder a un flujo operativo real.
- Conserva y migra las funciones actuales: maestro de stock, importación Excel/CSV, respaldo, recepción, movimientos, conteo cíclico, picking/traslado, SSCC y exportaciones Zebra.
- No elimines ni sobrescribas datos. Antes de migrar, crear respaldo verificable, manifiesto, validaciones y conciliación.
- No registrar operaciones de inventario directamente desde el navegador ni confiar en cantidades enviadas por el cliente. Las operaciones críticas deben ejecutarse en transacciones PostgreSQL mediante funciones/RPC seguras.
- No usar cuentas compartidas. Cada persona debe iniciar sesión con su propia identidad.
- No permitir que un usuario edite o elimine el historial de auditoría.
- No publicar secretos, service-role keys ni credenciales en el cliente, GitHub o logs.
- No declarar una función terminada hasta implementar, probar y verificar su comportamiento real.

## 2. TECNOLOGÍA Y ARQUITECTURA
- Next.js App Router + TypeScript + React.
- Supabase Auth para identidad y sesiones.
- PostgreSQL de Supabase como fuente única de verdad.
- RLS habilitado en todas las tablas expuestas.
- Operaciones de inventario mediante funciones transaccionales SECURITY DEFINER con search_path fijo, validación de usuario/rol, permisos mínimos y registro de auditoría.
- Supabase Realtime solo para notificaciones/actualizaciones; la base de datos confirma el estado definitivo.
- UI responsive mobile-first para PC, tablet y terminal móvil de bodega.
- Mantener importación Excel/CSV con vista previa, validación y reporte de errores.

## 3. INICIO DE SESIÓN Y CUENTAS
Crear:
- Pantalla de inicio de sesión con correo y contraseña.
- Recuperación de contraseña por correo.
- Invitación de usuarios por administrador; registro público deshabilitado por defecto.
- Alta, edición, desactivación y reactivación de usuarios.
- Cierre de sesión y cierre de otras sesiones cuando corresponda.
- Rutas protegidas en servidor y cliente; validar permisos siempre en servidor/base de datos.
- Perfil con nombre, correo, estado, rol, almacenes autorizados y último acceso.
- Nunca crear contraseñas por defecto ni mostrar contraseñas.
- Primer administrador mediante procedimiento de bootstrap seguro y documentado; nunca asumir que el primer usuario será administrador automáticamente.

## 4. ROLES Y PERMISOS
Implementar RBAC por almacén, con permisos granulares:
1. Administrador: usuarios, configuración, catálogos, permisos y reportes globales.
2. Supervisor: supervisión de almacenes autorizados, aprobaciones, ajustes y reversas justificadas.
3. Recepción: registrar recepciones, lotes, fechas, cantidades y documentos.
4. Operador de bodega: putaway, ubicaciones, traslados y movimientos autorizados.
5. Picking y despacho: reservas, preparación, verificación y despacho.
6. Control de calidad: inspecciones, bloqueos, liberaciones y cuarentena.
7. Auditor: solo lectura de existencias, documentos y trazabilidad.

Permisos deben validarse por acción, almacén y estado de la operación. La UI puede ocultar acciones, pero la seguridad real debe residir en RLS y funciones PostgreSQL.

## 5. MAESTRO DE PRODUCTOS E INVENTARIO
Conservar exactamente estos campos de inventario:
Cód. Art. | Artículo | SSCC Padre | Lote | Ubicación | Total Unids | Reserva | Disponible | KG Neto | SSCC | Almacén | Kg Bruto | F. Recep. | F. Prod. | F. Venc. | Info1 | Info2 | Cant Empaques | Cod. Empaque.

Reglas:
- SKU siempre como texto; preservar ceros iniciales.
- No fusionar productos por descripción.
- SIN CODIGO debe quedar pendiente de conciliación humana.
- Separar catálogo de productos de saldos de inventario.
- Identificar existencias por producto, lote, almacén, ubicación, estado y SSCC cuando aplique.
- Validar unidad de medida, cantidades, reservas y disponibilidad.
- No permitir stock negativo salvo política explícita y aprobada.
- Mantener fechas y trazabilidad de lote; soportar FEFO/FIFO configurable.

Almacenes iniciales:
- INSUMOS: almacén con ubicaciones en racks.
- and insumos: zona de recepción/despacho (muelle).

Formato de ubicación obligatorio: Pasillo-Columna-Nivel. Validar estructura y que la ubicación pertenezca al almacén correcto.

## 6. FLUJOS LOGÍSTICOS
Implementar de forma completa y trazable:
1. Recepción: proveedor/documento, fecha, productos, lote, vencimiento, cantidades, peso, SSCC, diferencias y evidencia.
2. Control de calidad: inspección, cuarentena, rechazo, liberación y responsable.
3. Putaway: asignación de ubicación y confirmación física.
4. Inventario: consulta por SKU, descripción, lote, SSCC, ubicación, almacén y estado.
5. Traslados internos y entre almacenes: origen/destino, cantidades, confirmación y estado.
6. Reservas: asignación, liberación, vencimiento y consumo.
7. Picking: ola/lista, prioridad, estrategia FEFO/FIFO, escaneo, faltantes y confirmación.
8. Packing: bultos, contenido, pesos y etiquetas.
9. Despacho: verificación, documento, transportista, fecha, usuario y confirmación.
10. Devoluciones: recepción, inspección y reincorporación o cuarentena.
11. Conteo cíclico: planificación, captura física, diferencias, aprobación y ajuste.
12. Ajustes: motivo obligatorio, evidencia, autorización según umbral y trazabilidad.
13. Reversas: nunca borrar el movimiento original; crear movimiento compensatorio relacionado.

## 7. AUDITORÍA OBLIGATORIA
Crear un ledger append-only de auditoría y movimientos. Cada evento debe registrar:
- ID único e idempotency key.
- Usuario autenticado (auth.uid), nombre/correo como snapshot informativo.
- Rol y almacén bajo los que actuó.
- Fecha/hora UTC generada por servidor.
- Tipo de operación y estado.
- Producto/SKU, descripción snapshot, lote y SSCC.
- Cantidad y unidad.
- Almacén y ubicación de origen y destino.
- Saldo anterior y posterior cuando aplique.
- Documento de referencia, motivo y observaciones.
- Entidad afectada y referencia a la operación original si es reversa.
- Correlation ID y metadatos técnicos no sensibles.

Reglas:
- Auditoría insert-only; sin UPDATE/DELETE para usuarios de aplicación.
- No confiar en actor_id enviado desde frontend: derivar identidad desde auth.uid().
- Registrar eventos en la misma transacción que modifica existencias.
- Si falla la auditoría, falla la operación completa.
- Evitar doble ejecución con idempotency key.
- Bloqueo/concurrencia segura; evitar carreras y sobreventa de stock.
- Registrar intentos denegados relevantes en un log de seguridad separado.
- Las correcciones se hacen con reversas o eventos compensatorios.

## 8. DASHBOARD Y REPORTES
- Stock total, reservado y disponible.
- Existencias por almacén, ubicación, producto, lote y estado.
- Recepciones y despachos por periodo.
- Productividad por usuario y tipo de operación.
- Diferencias de conteo y ajustes pendientes.
- Productos próximos a vencer y vencidos.
- Movimientos recientes y trazabilidad completa.
- Filtros, exportación CSV/Excel y reportes imprimibles.
- Los reportes por usuario deben respetar permisos y no exponer información fuera de su almacén.

## 9. ETIQUETAS, ESCANEO E INTEGRACIONES
- GS1-128 / SSCC con validación del dígito verificador y prefijo autorizado.
- No asumir que el prefijo 00780 está autorizado sin validación formal.
- Compatibilidad probada con impresoras Zebra y formatos aceptados por el modelo real.
- Escaneo por cámara o lector HID cuando sea viable.
- API REST documentada para ERP, con autenticación, idempotencia, límites y logs.
- No afirmar integración ERP hasta tener contrato y entorno de pruebas.

## 10. MIGRACIÓN DE DATOS EXISTENTES
- Inventariar el localStorage actual y archivos de respaldo.
- Exportar respaldo JSON y Excel original sin modificar.
- Importar a staging; preservar SKU como texto.
- Validar columnas, formatos, duplicados, lotes, ubicaciones, almacenes y cantidades.
- No deduplicar automáticamente registros dudosos.
- Generar informe de aceptados, rechazados y pendientes de conciliación.
- Ejecutar importación de prueba y comparar totales por SKU/lote/ubicación/almacén.
- Migración final solo después de aprobación explícita y respaldo verificable.
- Mantener manifiesto con hashes, fecha, conteos y versión del importador.

## 11. SEGURIDAD, DISPONIBILIDAD Y CALIDAD
- RLS con políticas restrictivas y pruebas negativas por rol.
- MFA opcional para administradores/supervisores si el proveedor lo permite.
- Validación server-side, protección de rutas y rate limiting en autenticación.
- Manejo de errores sin filtrar secretos ni datos personales.
- Backups y procedimiento de restauración probado.
- Pruebas unitarias, integración, concurrencia, RLS, migración y flujos end-to-end.
- Accesibilidad, estados vacíos, carga, error y conectividad intermitente.
- Nunca almacenar la fuente de verdad solo en localStorage.

## 12. FASES DE ENTREGA
A. Auditoría del sistema actual y respaldo.
B. Diseño de datos, auth, RBAC, RLS y auditoría.
C. Backend transaccional y pruebas de seguridad.
D. Inicio de sesión, gestión de usuarios y rutas protegidas.
E. Migración controlada de datos.
F. Flujos de recepción, calidad, putaway e inventario.
G. Traslados, reservas, picking, packing y despacho.
H. Conteos, devoluciones, ajustes y reversas.
I. SSCC, escaneo, etiquetas e integraciones.
J. Dashboard, reportes, pruebas de aceptación y despliegue.

En cada fase:
- Implementa sobre el código existente.
- Conserva datos y funciones que ya operan.
- Documenta cambios y decisiones.
- Ejecuta lint, tests y build.
- Informa qué quedó implementado, qué se probó y qué sigue bloqueado.
- Despliega primero a Preview; Production solo después de pruebas y aprobación del usuario.

## 13. CRITERIO DE ACEPTACIÓN FINAL
Un usuario de cada rol puede iniciar sesión y operar solo lo autorizado. Dos usuarios simultáneos ven el mismo inventario confirmado. Cada movimiento queda asociado al usuario real y a su contexto. No se puede alterar el historial. Las operaciones críticas son atómicas, idempotentes y concurrentes de forma segura. Los datos migrados cuadran con el respaldo. El sistema pasa pruebas de seguridad y operación antes de Production.

Empieza auditando el repositorio actual y entrega primero la arquitectura y la implementación real de la fase A/B. No inventes datos ni marques funciones pendientes como terminadas.
