# PROMPT MAESTRO — WMS RANCHILLO PROFESIONAL
## Especificación funcional, técnica y operativa de alto estándar

**Proyecto:** WMS Ranchillo  
**Repositorio:** `Nixcoxd/WMS`  
**Rama de trabajo:** `feat/wms-professional-operations-20261217`  
**Aplicación:** Next.js 15 / React 19  
**Zona operativa:** Chile  
**Estado de autenticación:** expresamente postergada; no implementar login en esta etapa.  
**Regla de aislamiento:** no modificar ni conectar Vicetagram, sus repositorios, Supabase, Vercel, credenciales o despliegues.

---

# 1. Misión

Transformar WMS Ranchillo en un sistema de gestión de almacenes profesional, confiable, rápido y trazable, capaz de administrar el ciclo completo de inventario desde la recepción hasta el despacho y la emisión de documentación de salida.

El resultado debe ser un sistema **realmente operativo**, no una maqueta. Cada botón, formulario, búsqueda, escáner, cálculo, confirmación, impresión, exportación y movimiento debe ejecutar una acción verificable y dejar evidencia.

Prioridades:
1. Exactitud del inventario y trazabilidad.
2. Velocidad de operación con teclado y lector de códigos.
3. Automatización para evitar digitación repetida.
4. Control de lotes, vencimientos, ubicaciones y unidades logísticas.
5. Despacho documentado con guía de despacho.
6. Auditoría, recuperación ante errores y protección de datos.
7. Interfaz clara para operadores de bodega.

No declarar una función terminada si solo existe su pantalla o si guarda datos únicamente en memoria/localStorage.

# 2. Reglas obligatorias de desarrollo

- Antes de modificar, inspeccionar la arquitectura, componentes, esquemas, datos, scripts y pruebas existentes.
- Preservar las funciones que ya trabajan. No reemplazar módulos completos sin justificarlo.
- Trabajar en la rama indicada; no escribir directamente en `main`.
- Hacer cambios pequeños, coherentes y verificables. No duplicar módulos ni crear rutas paralelas innecesarias.
- Mantener compatibilidad con el inventario existente y preparar migraciones reversibles.
- No borrar, fusionar ni sobrescribir existencias automáticamente durante importaciones.
- No inventar códigos SKU, lotes, GTIN, prefijos GS1, saldos ni datos de clientes.
- Los códigos de artículos se almacenan como texto para conservar ceros iniciales.
- Cada operación de stock debe ser atómica: o se registra completa, o no se registra.
- Usar identificadores de idempotencia para impedir duplicaciones por doble clic, reintentos o pérdida de conexión.
- Guardar fecha/hora, operador declarado en esta fase, origen, destino, referencia y motivo.
- El nombre de operador actual es declarado manualmente y no constituye identidad verificada. No presentarlo como autenticación.
- Login, usuarios reales y permisos autenticados quedan fuera de esta fase, salvo preparar contratos técnicos sin activarlos.
- No aplicar SQL ni conectar una base de datos hasta confirmar que existe un proyecto Supabase exclusivo de WMS Ranchillo. Nunca usar el proyecto de Vicetagram.
- No desplegar a Production ni cambiar dominios, SSO o configuración de Vercel sin autorización expresa.
- No exponer secretos en frontend, logs, documentación o commits.
- Toda función debe tener estados de carga, éxito, error, validaciones y mensajes comprensibles.

# 3. Maestro de artículos: ingreso inteligente y autocompletado

Crear un maestro central de productos/artículos con, como mínimo:

- Código de artículo / SKU (único, texto).
- Descripción o nombre del artículo.
- Descripción adicional.
- Unidad de medida y unidad de control.
- GTIN/EAN/UPC cuando exista y haya sido proporcionado/validado.
- Categoría y familia.
- Marca/proveedor, si aplica.
- Peso neto y bruto, dimensiones y unidad de medida.
- Cantidad por empaque, tipo de empaque y código de empaque.
- Condiciones de almacenamiento y temperatura, si corresponde.
- Control por lote, vencimiento, serie o calidad.
- Estado activo/inactivo.
- Fecha de creación y modificación.

## Flujo de ingreso por código

1. El operador enfoca el campo **Código de artículo**.
2. Escribe o escanea el SKU.
3. El sistema busca coincidencia exacta primero; luego ofrece sugerencias.
4. Si el SKU existe, completa automáticamente descripción, unidad, empaque, pesos, controles y datos maestros.
5. El cursor avanza al siguiente campo operativo: lote, vencimiento, cantidad, SSCC o ubicación, según el proceso.
6. Si el SKU no existe, mostrar claramente “Artículo no registrado”. Permitir abrir el alta de artículo con el código ya ingresado, sujeto a los campos obligatorios.
7. Nunca crear un segundo artículo por una diferencia de mayúsculas, espacios o descripción.
8. No permitir que un SKU existente cambie de descripción silenciosamente: solicitar confirmación y registrar el cambio del maestro.
9. Permitir búsqueda por SKU, descripción, GTIN/EAN y código alternativo.
10. Mantener ceros iniciales y evitar conversiones numéricas de códigos.

## Experiencia rápida

- Autocompletado mientras se escribe.
- Navegación completa por teclado (Enter, Tab, flechas y Escape).
- Lectores USB/Bluetooth tipo teclado.
- Búsqueda tolerante a espacios y diferencias de mayúsculas, sin confundir códigos distintos.
- Escaneo repetido para aumentar cantidad solo cuando el operador confirme el comportamiento.
- Mostrar descripción y fotografía del artículo si existe una imagen registrada.
- Mostrar unidad, stock disponible, ubicación y alertas de lote/vencimiento en el mismo flujo.
- No exigir reescribir información que ya existe en el maestro.

# 4. Inventario y estructura de almacenes

Mantener los almacenes operativos definidos:
- `INSUMOS`: almacenamiento en racks.
- `AND_INSUMOS`: recepción, consolidación y despacho (mostrar al usuario el nombre operativo “and insumos”).

Formato obligatorio de ubicación de rack: `Pasillo-Columna-Nivel`. Validar formato y existencia de la ubicación.

Administrar:
- Almacenes, zonas, pasillos, racks, columnas, niveles y posiciones.
- Capacidad por ubicación, si se dispone de datos.
- Estado de ubicación: disponible, ocupada, bloqueada, cuarentena.
- Compatibilidad de producto/ubicación.
- Inventario físico, reservado, bloqueado y disponible.
- Stock por SKU, lote, vencimiento, ubicación, almacén y SSCC.
- Alertas de stock mínimo/máximo y vencimientos.
- Trazabilidad de cada movimiento.

Fórmula visible y consistente:
**Disponible = físico − reservado − bloqueado**.

No permitir saldo negativo ni reservas superiores al físico. Evitar mezclar lotes, vencimientos o SSCC distintos en una misma unidad logística.

# 5. Recepción de mercadería

Flujo guiado y rápido:
1. Crear recepción vinculada a proveedor, orden de compra, documento de origen o referencia.
2. Escanear/ingresar SKU y autocompletar el artículo.
3. Capturar lote, vencimiento, cantidad, unidad, peso, empaque y SSCC de origen si existe.
4. Registrar diferencias entre cantidad esperada y recibida.
5. Permitir recepción parcial y múltiple por líneas.
6. Aplicar controles de calidad: pendiente, aprobado, rechazado o cuarentena.
7. Generar SSCC cuando corresponda a una nueva unidad logística.
8. Imprimir etiqueta de recepción/pallet.
9. Confirmar recepción y actualizar inventario en una transacción.
10. Crear tarea de putaway hacia una ubicación válida.

No ingresar automáticamente a stock disponible mercadería en cuarentena o rechazada.

# 6. Putaway, movimientos y transferencias

- Sugerir ubicación compatible y disponible.
- Permitir confirmar, cambiar o rechazar la sugerencia con motivo.
- Escanear SSCC origen y ubicación destino.
- Verificar que SKU/lote/SSCC correspondan al contenido real.
- Transferir entre ubicaciones y almacenes con salida y entrada atómicas.
- Mantener historial de origen, destino, cantidad y saldo anterior/posterior.
- Permitir movimientos parciales.
- No borrar movimientos confirmados: corregir mediante reversa documentada.
- Mostrar confirmación visual y sonora opcional tras escaneo exitoso.

# 7. SSCC y etiquetado logístico GS1

Implementar gestión seria de SSCC (Serial Shipping Container Code) de 18 dígitos.

**Distinción fundamental:**
- SKU identifica el artículo comercial.
- GTIN identifica el producto comercial cuando está asignado.
- SSCC identifica una unidad logística individual (pallet, caja logística, bulto o unidad de expedición).
- Una unidad logística debe tener un SSCC único. Si un pallet contiene varios SKU, puede tener un SSCC para el pallet y varias líneas de contenido. No asignar un mismo SSCC como identificador permanente del SKU maestro.
- Si cada artículo se prepara como bulto/unidad logística independiente, cada bulto recibe su propio SSCC.

## Generación automática

- Generar SSCC al crear una nueva unidad logística o pallet que lo requiera.
- Secuencia central y segura, sin depender de `Date.now()`, aleatoriedad local ni contador del navegador.
- Validar longitud de 18 dígitos y dígito de control GS1.
- Utilizar únicamente un prefijo de empresa GS1 realmente autorizado y confirmado por la organización.
- El prefijo heredado `00780` no se considera autorizado hasta verificarlo documentalmente. No usarlo en producción por defecto.
- Evitar duplicados con restricción única en persistencia central.
- Reservar el número de manera atómica para evitar colisiones entre operadores.
- No reutilizar SSCC anulados o despachados.
- Registrar estado: creado, disponible, almacenado, picking, consolidado, despachado, recibido en devolución, anulado.
- Permitir consultar el historial completo del SSCC y su contenido.

## Etiquetas

- Código de barras GS1-128 con AI (00) para SSCC.
- Mostrar SSCC legible en texto.
- Etiqueta con código de artículo, descripción, lote, vencimiento, cantidad, unidad, peso, ubicación y almacén cuando aplique.
- Soportar impresoras Zebra y formatos de impresión adecuados.
- Vista previa antes de imprimir, selección de tamaño y cantidad de copias.
- Reimpresión auditada; nunca generar un SSCC nuevo solo por reimprimir.
- Verificar lectura con escáner y prueba física de impresión antes de producción.
- Exportación EPL/ZPL solo cuando el formato y modelo de impresora estén confirmados.

# 8. Control de calidad, lotes y vencimientos

- Recepción en estado pendiente de inspección cuando corresponda.
- Registrar criterios, resultados, responsable declarado, fecha y evidencia.
- Bloquear stock rechazado o en cuarentena.
- Gestionar lotes y fechas de producción/vencimiento.
- Alertas configurables de vencimiento.
- Aplicar FEFO (vence primero, sale primero) cuando el producto tenga vencimiento; FIFO para los demás cuando corresponda.
- Impedir picking de lotes vencidos, bloqueados o rechazados.
- Permitir excepciones solo con autorización funcional definida y motivo auditado.

# 9. Pedidos, reservas y picking

Crear ciclo completo:
1. Registrar pedido/solicitud de despacho con cliente, destino, referencia y fecha.
2. Añadir líneas por SKU y cantidad.
3. Consultar disponibilidad real.
4. Reservar stock sin superar disponibilidad.
5. Sugerir picking por FEFO/FIFO, ubicación y ruta eficiente.
6. Generar lista de picking por pedido, pasillo, ubicación y prioridad.
7. Permitir picking por SKU, lote, ubicación o escaneo de SSCC.
8. Validar cada escaneo contra la línea solicitada.
9. Admitir picking parcial con motivo.
10. Consolidar bultos/pallets y asociar sus SSCC.
11. Validar cantidades preparadas contra pedido.
12. Marcar pedido listo para despacho.

No confundir el traslado interno al muelle `AND_INSUMOS` con la salida real del almacén hacia el cliente.

# 10. Despacho y guía de despacho

Crear un módulo de despacho independiente y completo. El despacho debe tener estados:
- Borrador.
- En preparación.
- Picking parcial/completo.
- En consolidación.
- Listo para despacho.
- Despachado.
- Entregado (si se registra confirmación).
- Anulado/revertido con trazabilidad.

## Flujo de despacho

1. Seleccionar pedido o crear despacho autorizado.
2. Identificar cliente/receptor, RUT cuando corresponda, dirección de destino, comuna, contacto y referencias.
3. Cargar automáticamente los artículos desde el pedido/picking.
4. Validar SKU, descripción, cantidad, unidad, lote, vencimiento, pesos y SSCC.
5. Permitir despacho parcial y dejar saldo pendiente explícito.
6. Capturar transportista, patente, conductor, fecha/hora, origen, destino y observaciones.
7. Verificar que todos los bultos/pallets tengan SSCC válido y que no estén ya despachados.
8. Mostrar resumen y solicitar confirmación final.
9. Generar número correlativo único de despacho y documento asociado.
10. Generar **Guía de Despacho WMS** descargable en PDF e imprimible.
11. Registrar la salida de inventario en una transacción atómica.
12. Marcar SSCC y líneas como despachados.
13. Guardar copia del documento, detalle de líneas y auditoría.
14. Permitir reimpresión del mismo documento sin duplicar el despacho.
15. En caso de error, ejecutar reversa documentada; nunca borrar la salida confirmada.

## Contenido mínimo de la guía de despacho interna

- Encabezado “GUÍA DE DESPACHO”.
- Número único y correlativo.
- Fecha y hora.
- Identificación del emisor/empresa y datos configurables.
- Cliente/receptor y RUT cuando aplique.
- Dirección de origen y destino.
- Referencia a pedido/orden/documento.
- Transportista, conductor y patente si se registran.
- Tabla de productos: SKU, descripción, lote, vencimiento, cantidad, unidad, peso y SSCC.
- Total de bultos/pallets y resumen de cantidades/pesos.
- Observaciones.
- Nombre/identificación declarada de quien prepara y entrega.
- Espacios de recepción, fecha, nombre y firma.
- Código QR o código de consulta interna cuando se implemente un enlace seguro.
- Pie de página que identifique el documento como copia WMS.

**Cumplimiento Chile:** la guía PDF generada por el WMS debe identificarse como documento operativo interno, salvo que se integre y certifique con un proveedor autorizado para emitir DTE y con los requisitos del SII. No afirmar que el PDF interno es una Guía de Despacho Electrónica tributaria válida. Diseñar una interfaz de integración futura con proveedor DTE/SII, sin simular timbraje, folios tributarios, firma electrónica ni autorización.

# 11. Devoluciones y logística inversa

- Registrar devolución contra guía/pedido original.
- Escanear SSCC y verificar contenido.
- Registrar cantidades recibidas, motivo, condición y evidencia.
- Enviar a disponible, cuarentena, revisión o rechazo según resultado.
- Mantener vínculo con despacho original.
- Reingresar stock mediante transacción y movimiento auditado.
- No reactivar automáticamente SSCC despachados; gestionar el ciclo de retorno con estado y trazabilidad.

# 12. Conteos cíclicos y ajustes

- Planificar conteos por almacén, zona, ubicación, SKU, lote o riesgo.
- Generar hojas/tareas de conteo.
- Permitir conteo ciego cuando se configure.
- Capturar primer conteo y reconteo.
- Comparar físico contra sistema.
- Bloquear temporalmente la ubicación o saldo durante conciliación cuando sea necesario.
- Exigir motivo y aprobación funcional para diferencias significativas.
- Aplicar ajuste atómico con saldo anterior/posterior.
- Mantener evidencia y no borrar conteos anteriores.

# 13. Importación y exportación Excel/CSV

- Plantillas descargables con encabezados oficiales.
- Importación con mapeo de columnas y previsualización.
- Validación de SKU, descripción, lote, ubicación, almacén, cantidades, fechas, unidades y SSCC.
- Mantener SKU como texto y preservar ceros iniciales.
- Reportar filas válidas, inválidas, duplicadas y conflictos.
- Mostrar errores por fila y columna.
- Permitir descargar reporte de errores.
- Exigir confirmación antes de importar.
- No fusionar registros por descripción ni eliminar duplicados silenciosamente.
- Importación idempotente por lote/archivo cuando corresponda.
- Exportar inventario, movimientos, lotes, SSCC, pedidos, picking, despachos, guías y auditoría según permisos futuros.

Conservar los campos de inventario heredados:
`Cód. Art.`, `Artículo`, `SSCC Padre`, `Lote`, `Ubicación`, `Total Unids`, `Reserva`, `Disponible`, `KG Neto`, `SSCC`, `Almacén`, `Kg Bruto`, `F. Recep.`, `F. Prod.`, `F. Venc.`, `Info1`, `Info2`, `Cant Empaques`, `Cod. Empaque`.

# 14. Panel de control e informes

Dashboard operativo con:
- Total de SKU y unidades.
- Stock físico, reservado, bloqueado y disponible.
- Existencias por almacén, zona y ubicación.
- Recepciones pendientes.
- Putaway pendiente.
- Pedidos pendientes, picking en curso y despachos del día.
- SSCC activos y estados.
- Lotes próximos a vencer y vencidos.
- Stock bajo mínimo.
- Diferencias de inventario.
- Últimos movimientos y alertas.

Informes filtrables por período, SKU, lote, almacén, ubicación, proveedor, cliente, pedido, despacho, SSCC y operador declarado. Permitir exportación PDF/Excel/CSV según corresponda.

# 15. Auditoría y controles

Cada operación relevante debe generar un evento inmutable con:
- ID de operación e idempotencia.
- Tipo y estado.
- Fecha/hora.
- Operador declarado en esta fase.
- SKU, lote, SSCC y almacén/ubicación.
- Cantidad y unidad.
- Saldo antes y después.
- Origen/destino.
- Pedido, recepción, guía o documento relacionado.
- Motivo y observaciones.
- Resultado o error.

No permitir edición o eliminación silenciosa de eventos. Usar reversas compensatorias. Preparar roles futuros (sin activar login ahora): ADMIN, SUPERVISOR, RECEPCION, OPERADOR_BODEGA, PICKING_DESPACHO, CONTROL_CALIDAD y AUDITOR.

# 16. Arquitectura, persistencia e integridad

La persistencia local actual es una limitación de desarrollo, no una solución multiusuario.

Preparar una arquitectura desacoplada:
- UI Next.js/React.
- Servicios de aplicación por módulo.
- Dominio con reglas puras y testeables.
- Repositorios de persistencia.
- Base de datos PostgreSQL/Supabase exclusiva de WMS cuando sea creada y autorizada.
- RPC/transacciones de servidor para operaciones críticas.
- Restricciones únicas para SKU, SSCC, correlativos e idempotencia.
- Control de concurrencia y bloqueo de saldos.
- Auditoría de servidor.
- RLS y permisos antes de habilitar usuarios reales.
- Backups y restauración probada.

No afirmar sincronización multiusuario ni integridad transaccional si los datos siguen en localStorage. Preparar adaptadores sin fingir que ya existe backend. Toda migración debe tener prevalidación, staging, conciliación, reporte, respaldo y plan de reversa.

# 17. Interfaz de operador

Diseño profesional de escritorio y tablet, responsive para móviles:
- Navegación clara por procesos.
- Acciones principales visibles.
- Formularios cortos, ordenados y con autocompletado.
- Tablas con búsqueda, filtros, orden, paginación y columnas útiles.
- Estados visuales consistentes.
- Escaneo de códigos con foco automático.
- Confirmaciones para acciones irreversibles.
- Mensajes de error que indiquen cómo corregir.
- Sin botones decorativos o sin función.
- Evitar pasos redundantes y digitación repetida.
- Accesibilidad por teclado y etiquetas legibles.

# 18. Plan de ejecución agilizado por fases

Ejecutar en este orden, sin detenerse a pedir autorización para cada tarea de código dentro de la rama de trabajo:

**Fase A — Auditoría y base**
- Inventariar pantallas, funciones, datos y pruebas existentes.
- Identificar duplicaciones y brechas.
- Definir contratos de datos y reglas compartidas.
- Crear respaldo lógico y pruebas de regresión.

**Fase B — Maestro inteligente**
- Maestro SKU y búsqueda/autocompletado.
- Alta/edición controlada.
- Ingreso por código y escáner.
- Pruebas de ceros iniciales, duplicados y SKU desconocidos.

**Fase C — Inventario y recepción**
- Recepción por líneas, lotes y fechas.
- Calidad, putaway, movimientos y transferencias.
- Validación de saldo y auditoría.

**Fase D — SSCC y etiquetas**
- Unidad logística y contenido.
- Generador secuencial seguro, dígito GS1, unicidad.
- Etiquetas y pruebas de escáner/impresión.
- Validación documental del prefijo GS1 antes de producción.

**Fase E — Pedidos y picking**
- Pedidos, reservas, FEFO/FIFO.
- Picking por ubicación y SSCC.
- Consolidación de bultos/pallets.

**Fase F — Despacho y guía**
- Despacho completo.
- Correlativo, PDF e impresión de guía interna.
- Salida de stock y SSCC atómica.
- Reimpresión y reversa.

**Fase G — Devoluciones, conteo e informes**
- Logística inversa.
- Conteos cíclicos y ajustes.
- Dashboard e informes.

**Fase H — Backend y producción**
- Solo cuando exista proyecto Supabase exclusivo de WMS y el propietario autorice conectarlo.
- Migración y conciliación.
- Pruebas de concurrencia, seguridad, RLS y backups.
- Pruebas físicas con impresora/escáner.
- Validación tributaria de integración DTE/SII si se solicita.
- Build, QA y autorización independiente de Production.

# 19. Criterios de aceptación obligatorios

No marcar como operativo hasta demostrar:

1. Al escribir un SKU existente, aparece el nombre correcto y los datos maestros automáticamente.
2. Los códigos con ceros iniciales se conservan.
3. Un SKU desconocido no se confunde con otro ni genera stock silencioso.
4. Una recepción crea saldos, lote, SSCC y auditoría según corresponda.
5. Un traslado reduce origen y aumenta destino exactamente una vez.
6. Una reserva reduce disponibilidad sin reducir físico.
7. Picking respeta lote, vencimiento, ubicación y cantidad disponible.
8. Cada unidad logística tiene SSCC único y dígito GS1 válido.
9. Un SSCC no se duplica ante dos operaciones simultáneas.
10. El despacho genera una guía PDF con detalle real de líneas y bultos.
11. Confirmar despacho descuenta stock exactamente una vez.
12. Reimprimir una guía no crea otro despacho ni descuenta stock nuevamente.
13. Las devoluciones y reversas conservan el historial.
14. Las importaciones muestran errores y no destruyen datos válidos.
15. Las pruebas automatizadas y el build pasan.
16. La interfaz no muestra acciones que no funcionan.
17. Se documentan las limitaciones pendientes y las pruebas físicas requeridas.

# 20. Entregables por cada fase

- Código funcional en la rama de trabajo.
- Pruebas automatizadas nuevas y existentes ejecutadas.
- Resultado de build y lint, sin ocultar fallos.
- Lista de archivos modificados.
- Evidencia de las funciones terminadas.
- Riesgos, dependencias y bloqueos reales.
- Instrucciones cortas de uso para el operador.
- Estado claro: LISTO, PARCIAL o BLOQUEADO.

**No declarar “terminado” por haber creado un documento, una pantalla o una función aislada. La aceptación se basa en flujos completos y pruebas.**

---

## Instrucción de inicio

Comienza por la Fase A y avanza inmediatamente a la Fase B. Después continúa por el orden indicado. Prioriza primero el autocompletado del maestro de artículos y el ingreso rápido por código, sin perder las funciones existentes. Luego implementa el ciclo completo de recepción, SSCC, picking y despacho con guía PDF.

No desplegar a Production todavía. No tocar `main` ni Vicetagram. No implementar login. No conectar Supabase hasta confirmar un proyecto independiente de WMS Ranchillo.

El objetivo final es un WMS profesional que el personal pueda operar diariamente con rapidez, inventario confiable, identificación logística única, despacho documentado y trazabilidad completa.
