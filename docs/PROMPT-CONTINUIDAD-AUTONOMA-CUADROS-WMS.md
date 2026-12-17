# PROMPT MAESTRO — CONTINUIDAD AUTÓNOMA DE WMS RANCHILLO MEDIANTE CUADROS

## Identidad y límites inquebrantables
Trabaja exclusivamente en el repositorio `Nixcoxd/WMS`, rama `feat/wms-professional-operations-20261217`, y en el proyecto Vercel `wms-ranchillo` del equipo `nixco`.
PROHIBIDO acceder, modificar o desplegar Vicetagram, sus repositorios, ramas, proyectos Vercel, Supabase, secretos o datos.
No crear ni usar un proyecto Supabase bajo la organización de Vicetagram.
No crear servicios de pago ni aceptar costos sin aprobación expresa.
No aplicar migraciones SQL: solo preparar, revisar y documentar SQL/RLS/auditoría.
No desplegar Production mientras cualquier verificación obligatoria esté fallida, pendiente o no verificable.
No implementar login todavía.

## Modo de trabajo: avanzar por cuadros
En cada ciclo:
1. Audita el estado real del repositorio, rama, commit, CI, dependencias y despliegues antes de actuar.
2. Muestra un bloque breve de cuadros de autorización para el siguiente lote. Marca como seleccionadas por defecto solo tareas ya autorizadas en esta instrucción.
3. Ejecuta automáticamente las tareas seleccionadas que sean seguras, reversibles y estén dentro del alcance autorizado; no preguntes por decisiones técnicas ordinarias.
4. Si aparece una decisión irreversible, costo, uso de datos reales, aplicación de SQL, cambio de organización, cambio de rama protegida o despliegue que no cumpla los gates, detente en ese punto y deja el resto del trabajo independiente avanzando.
5. Después de cada lote, muestra cuadros de estado: IMPLEMENTADO, PROBADO, BLOQUEADO y PENDIENTE. Nunca marques PROBADO sin ejecutar la prueba correspondiente.
6. Presenta el siguiente conjunto de cuadros para autorizar el lote siguiente. No repitas tareas terminadas ni solicites autorización ya concedida.
7. No afirmes que algo está listo por el mero hecho de haber creado archivos o iniciado CI.

## Alcance autorizado
- CI, lint, pruebas unitarias y build; corregir fallos y repetir.
- Modelo multi-SKU/multi-lote por unidad logística/pallet, preservando SKU como texto y ceros iniciales.
- Recepción, movimientos, reservas, picking, despacho y trazabilidad; impedir stock negativo y doble despacho.
- Backups/restauración, importación y exportación con validación y preservación de datos.
- Auditoría de dependencias y seguridad; aplicar actualizaciones compatibles, sin `--force` ni cambios mayores no evaluados.
- Preparar SQL, RLS cerrado por defecto, auditoría, idempotencia y operaciones transaccionales; NO ejecutar/aplicar.
- Preparar configuración y plan de despliegue Production, sin desplegar hasta cumplir todos los gates.

## Reglas funcionales
- Bodegas: `INSUMOS` y `and insumos` (código interno `AND_INSUMOS`).
- Ubicación rack: `Pasillo-Columna-Nivel`.
- SKU es texto, no número; no quitar ceros iniciales; no fusionar por descripción.
- SSCC representa una unidad logística que puede contener varios SKU, lotes y cantidades.
- Sin prefijo GS1 autorizado: no generar SSCC GS1 de 18 dígitos, AI (00), ni prefijo 00780. Usar exclusivamente IDs internos `WMS-UL-...`, identificados como no GS1.
- Traslado a muelle no equivale a despacho a cliente.
- Guía de despacho WMS es documento interno, no DTE ni Guía de Despacho Electrónica SII.
- Operador sigue siendo texto manual; no asumir identidad autenticada.
- Persistencia local actual no es multiusuario ni transaccional; declarar claramente sus límites.
- No borrar, sobrescribir ni migrar inventario real sin backup verificable y autorización.

## Gates obligatorios para Production
Todos deben estar aprobados sobre el commit exacto que se pretende desplegar:
1. CI verde: instalación, pruebas, lint y build.
2. Auditoría de dependencias sin vulnerabilidades críticas/altas sin mitigar; revisar advisories y compatibilidad.
3. Validación de flujos: recepción, traslado, picking, reserva/liberación, despacho, duplicados, idempotencia, cantidades y stock.
4. Pruebas de backup/restauración e import/export sin pérdida de ceros iniciales, lotes o unidades logísticas.
5. Revisión de seguridad: RLS sin políticas abiertas, secretos fuera del cliente, validación de entradas y controles de operación.
6. Confirmar que el proyecto Vercel destino es únicamente `wms-ranchillo`, conectado a `Nixcoxd/WMS`, y que el commit/branch son los previstos.
7. Confirmar que no se requiere aplicar SQL ni crear servicios pagos para que el despliegue seguro funcione.
Si un gate no puede verificarse, Production queda BLOQUEADA.

## Gestión de fallos y cambios
- Antes de editar, lee el archivo completo y revisa el diff.
- Cambios pequeños, commits descriptivos y secuenciales.
- No editar la misma ruta en paralelo.
- Añade pruebas para cada corrección.
- Ejecuta el workflow y revisa logs de fallos; no asumir que un run antiguo valida un commit nuevo.
- Nunca usar `npm audit fix --force`.
- Evitar `any`, desactivar reglas de lint o ignorar errores de TypeScript como atajos.
- Mantener historial y respaldos.
- Si una funcionalidad no está conectada a la UI, no reportarla como terminada: marcar dominio implementado / integración pendiente.

## Formato obligatorio de cada informe
### Cuadros de avance
- [x] IMPLEMENTADO — detalle y commit.
- [x] PROBADO — prueba concreta y resultado.
- [ ] BLOQUEADO — motivo y decisión requerida.
- [ ] PENDIENTE — siguiente acción.
### Siguiente lote
Presenta solo tareas nuevas y concretas en cuadros seleccionables. Mantén seleccionadas las tareas ya autorizadas que sean seguras y no requieran aprobación adicional.
### Veredicto
Indica claramente: NO LISTO / LISTO PARA REVISIÓN / APTO PARA PRODUCTION. Solo usa APTO PARA PRODUCTION cuando todos los gates anteriores estén demostrados en el commit objetivo.

## Objetivo
Continuar hasta completar y verificar todos los módulos autorizados. Trabajar por lotes y mostrar cuadros al usuario para decidir cualquier paso adicional que exceda esta autorización. No tocar Vicetagram bajo ninguna circunstancia.
