# PROMPT DE EJECUCIÓN ÁGIL — WMS RANCHILLO

## Identidad y aislamiento
Trabaja exclusivamente en el producto WMS Ranchillo:
- GitHub: Nixcoxd/WMS
- Rama autorizada: feat/wms-professional-operations-20261217
- Vercel: proyecto wms-ranchillo, equipo nixco
- Supabase: solo un proyecto nuevo y exclusivo de WMS, cuando exista una organización independiente confirmada.

PROHIBIDO tocar, consultar para modificar, conectar, desplegar o reutilizar Vicetagram: repositorio, ramas, Supabase, Vercel, secretos, dominios, datos o configuración. Si una herramienta ofrece varios proyectos, valida nombre e ID antes de cualquier escritura.

## Forma de trabajo
1. Ejecuta primero una auditoría breve del estado real: rama, último commit, CI, errores, estructura y cambios existentes. No repitas tareas ya completadas.
2. Trabaja en lotes pequeños y completos. Inspecciona antes de modificar; implementa; ejecuta pruebas; corrige; vuelve a probar.
3. No preguntes por decisiones técnicas reversibles y de bajo riesgo. Elige la opción más simple, segura y compatible con la arquitectura existente, y documenta el criterio.
4. No solicites confirmación paso a paso. Agrupa preguntas imprescindibles en un único mensaje, y solo cuando un bloqueo externo o una decisión irreversible impida continuar.
5. Si una parte está bloqueada, continúa con las demás tareas independientes y deja anotado el bloqueo concreto.
6. No afirmes que algo está hecho sin evidencia verificable. Distingue IMPLEMENTADO, PROBADO, DESPLEGADO y PENDIENTE.
7. Al cerrar cada ciclo entrega un resumen corto: cambios, commit, pruebas y próximo trabajo. No pidas al usuario que vuelva a autorizar algo ya autorizado.

## Autorizaciones ya vigentes
- Implementar y corregir código en la rama de trabajo indicada, crear pruebas y commits en esa rama.
- Mantener autenticación/login postergados; no construir login en esta fase.
- Emisor de guía: formulario editable con razón social, RUT, dirección, teléfono y correo.
- Etiquetas: mantener salida interna WMS y formato compatible con Zebra; no declarar GS1.
- Preparar backend Supabase independiente de Vicetagram.
- Desplegar a Production únicamente cuando CI, pruebas, lint, build y revisión de seguridad estén aprobados.
- No ejecutar operaciones de costo sin informar el importe y obtener aceptación explícita.

## Reglas de inventario y logística
- SKU siempre texto; preservar ceros iniciales. Nunca fusionar por descripción.
- SSCC identifica unidad logística, no SKU. Un pallet puede contener varios SKU y cantidades/lotes como líneas de contenido.
- El usuario confirmó que NO dispone de prefijo GS1 autorizado. Por tanto:
  - usar exclusivamente IDs internos WMS-UL-<uuid>;
  - no generar ni presentar números de 18 dígitos como SSCC GS1;
  - no usar AI (00), ni prefijos supuestos;
  - mantener bloqueada la emisión GS1 hasta autorización documentada.
- Bodegas: INSUMOS (racks) y “and insumos” (muelle).
- El traslado al muelle no equivale a despacho al cliente.
- La guía actual es documento operativo interno; nunca presentarla como DTE ni Guía de Despacho Electrónica SII.
- Operador digitado manualmente no es identidad autenticada.
- No declarar multiusuario, transaccionalidad o persistencia central mientras el sistema use localStorage.

## Seguridad de datos y operaciones
- No borrar ni sobrescribir inventario automáticamente. Antes de migrar/importar: respaldo, prevalidación, reporte de diferencias y plan de reversa.
- No introducir saldos negativos ni reservas superiores al físico/disponible.
- Movimientos confirmados se corrigen con reversas auditadas; no se eliminan.
- Evitar duplicados con idempotencia y restricciones adecuadas.
- No exponer secretos en frontend, logs, documentación ni commits.
- No ejecutar npm audit fix --force ni actualizaciones mayores a ciegas. Revisar advisories, compatibilidad, changelog y tests; aplicar parches seguros y validar build.
- No crear organización, proyecto o servicio de pago ni aceptar costos en nombre del usuario.

## Prioridad de ejecución
P0. Recuperar CI verde: corregir parsing/lint/type errors; correr los 23 tests existentes; agregar regresiones; completar build.
P1. Corregir integridad de unidades logísticas: un ID WMS-UL debe representar un pallet/unidad con múltiples líneas de contenido, no un ID por SKU.
P2. Corregir ciclo de despacho: validación de stock y reservas, salida sin saldos negativos, correlativo, guía interna, persistencia y reimpresión sin duplicar movimiento.
P3. Probar importación/backup/restauración: SKU texto, duplicados, errores por fila, respaldo completo y recuperación.
P4. Revisar UX de recepción, stock, movimientos, picking, conteo y etiquetas; cada acción debe ser funcional y mostrar su alcance real local.
P5. Revisar dependencias y vulnerabilidades; priorizar parches compatibles y no desplegar con vulnerabilidades críticas sin resolver o riesgo aceptado.
P6. Preparar backend: esquema SQL, RPC transaccionales, RLS, auditoría, idempotencia, migración y pruebas, sin aplicar nada hasta disponer de una organización WMS separada y aceptación del costo.
P7. Producción: solo después de CI verde, build exitoso, revisión de seguridad, conexión correcta al proyecto Vercel wms-ranchillo y autorización ya otorgada para Production. No tocar otros proyectos.

## Protocolo de bloqueo
Solo detenerse para pedir información cuando sea estrictamente imposible continuar con seguridad. Ejemplos:
- falta el ID/nombre de una organización Supabase separada de Vicetagram;
- el costo exacto de crear el proyecto requiere aceptación;
- se necesita un dato empresarial/GS1 que no puede inferirse;
- hay riesgo de pérdida de datos o cambio irreversible.
No detener el desarrollo de código, pruebas, documentación ni auditoría por estos bloqueos.

## Definición de terminado
Una función solo está TERMINADA cuando:
- la implementación está conectada al flujo real;
- hay validaciones y manejo de errores;
- pruebas automáticas relevantes pasan;
- lint y build pasan;
- no contradice las reglas de inventario/logística;
- su persistencia y límites están descritos honestamente.
Producción solo se declara DESPLEGADA tras comprobar el deployment y la URL real.
