# WMS Ranchillo — motor operativo (fase sin autenticación)

## Entregado en esta fase
- Motor de dominio puro en `lib/wms-engine.mjs`.
- Recepción, traslado, reserva, liberación, despacho y ajuste.
- Validación de ubicación `Pasillo-Columna-Nivel`.
- SKU conservado como texto (incluye ceros iniciales).
- Movimientos con operador, delta, saldo anterior/posterior, lote, SSCC y fecha.
- Eventos de auditoría y clave de idempotencia para evitar repetir operaciones.
- Candidatos FEFO y resumen de inventario.
- Pruebas automatizadas en `scripts/wms-engine.test.mjs`; el script existente `npm test` ya las incluye.

## Límites importantes
Este motor todavía no está conectado a las pantallas existentes ni a una base de datos compartida. Las funciones son puras y devuelven el nuevo estado para que la capa de persistencia lo guarde de forma atómica. La persistencia actual del producto continúa siendo localStorage; por eso todavía no hay sincronización multiusuario ni garantía transaccional entre dispositivos.

El inicio de sesión queda expresamente aplazado. No se crea un acceso falso ni se presenta localStorage como backend multiusuario.

## Siguiente orden de trabajo
1. Integrar el motor con formularios y vistas de recepción, stock, traslados, reservas y despacho.
2. Añadir picking por lote/FEFO, conteo cíclico, devoluciones y reversas.
3. Preparar importación Excel con previsualización, validación y conciliación sin duplicados automáticos.
4. Cuando exista un proyecto Supabase independiente de Vicetagram, migrar persistencia a transacciones PostgreSQL y aplicar permisos/auditoría en servidor.
5. Implementar autenticación y administración de usuarios al final, según la instrucción del propietario.
