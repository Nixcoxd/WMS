# WMS Ranchillo — reconstrucción empresarial

Fecha de inicio: 2026-12-21

## Decisiones oficiales del propietario

- Datos: ELIMINAR los datos operativos heredados para iniciar una base limpia. Antes de cualquier borrado se debe generar y verificar un respaldo exportable. No se eliminarán el repositorio, el historial Git, el proyecto Vercel, secretos, cuentas externas ni datos ajenos a WMS.
- Autenticación: SÍ. Usuarios individuales, sesiones seguras, roles y permisos por operación/almacén.
- Almacenes: MULTI-ALMACÉN desde el modelo inicial.
- Alcance: SISTEMA COMPLETO, con módulos integrados y pruebas antes de Production.

## Restricciones de infraestructura

- Repositorio autorizado: Nixcoxd/WMS.
- Rama de reconstrucción: rebuild/wms-enterprise-20261221.
- Proyecto Vercel autorizado: wms-ranchillo (proyecto existente).
- No modificar Vicetagram ni otros proyectos.
- No reutilizar el proyecto Supabase Vicetagram. A la fecha de esta auditoría, la cuenta solo expone la organización Vicetagram; falta una organización Supabase dedicada a WMS antes de crear la base de datos.
- No borrar datos de navegadores remotos desde el servidor: el inventario local heredado debe quedar respaldado y su retirada se implementará con una migración explícita de cliente cuando exista backend y plan de corte.

## Diagnóstico de partida

La app publicada es Next.js 15 / React 19. El componente principal persiste inventario, movimientos, guías y estado de dominio en localStorage. No existe autenticación real, backend transaccional compartido ni multiusuario. La UI contiene maestro de stock, recepción, movimientos, conteo, picking/despacho, etiquetas, informes y acceso al sistema heredado. Los identificadores WMS-UL- son internos, no SSCC GS1; no se debe emitir AI (00) ni afirmar cumplimiento GS1 sin prefijo autorizado.

## Referencia funcional: invasWMS

Usar como referencia de cobertura funcional, sin copiar marca, textos, diseño ni código:
- Entrada: citas/recepción, devoluciones, control de calidad/evidencias, etiquetado, cross-docking y put-away.
- Inventario: stock en tiempo real, lote/serie/vencimiento, FEFO/FIFO/LIFO configurable, conteos, auditorías, reposición y alertas.
- Salida: pedidos, asignación, picking por pedido/zona/ola, consolidación, carga, despacho, seguimiento y evidencia de entrega.
- Transporte/patio: citas, vehículos, transportistas y control de entrada/salida como módulo posterior integrado.
- Analítica: KPIs, OTIF/fill-rate, tableros, reportes, alertas y trazabilidad/kardex.
- Integraciones: API/webhooks y conectores ERP/TMS/e-commerce como capacidades extensibles, no dependencias ficticias de la primera puesta en marcha.

## Arquitectura objetivo

- Next.js App Router + TypeScript, Supabase Auth y PostgreSQL como fuente única de verdad.
- Separación organización/empresa, sitios, almacenes, zonas, ubicaciones y permisos.
- Modelo de inventario por artículo + lote/serie + estado + ubicación + unidad logística; SKU como texto para conservar ceros iniciales.
- Libro de movimientos inmutable y transacciones SQL/RPC para recepción, reserva, liberación, traslado, conteo, picking, carga y despacho.
- Idempotencia, bloqueo/concurrencia, validaciones en servidor, auditoría con usuario/fecha/origen y RLS de mínimo privilegio.
- No confiar en user_metadata para autorización. Roles/permisos en tablas protegidas o app_metadata controlada.
- Storage privado para documentos y evidencias, con políticas RLS.
- La UI no podrá escribir existencias directamente: toda mutación pasa por operaciones transaccionales del servidor.

## Fases y puertas de calidad

1. Auditoría, respaldo verificable y mapa de datos heredados.
2. Modelo de datos, migraciones versionadas, Auth, RBAC, RLS y pruebas de aislamiento multiempresa/almacén.
3. Motor transaccional de inventario, auditoría, idempotencia y concurrencia.
4. Maestros, ubicaciones, recepción, put-away, devoluciones y QA.
5. Inventario, lotes, vencimientos, conteos, reservas y reposición.
6. Pedidos, estrategias de picking, consolidación, despacho, guías internas y seguimiento.
7. Unidades logísticas/etiquetas, reportes, alertas, evidencias e integraciones.
8. QA automatizado, pruebas de seguridad/RLS, build, revisión móvil y pruebas operativas.
9. Corte controlado: respaldo final, inicialización limpia según decisión del propietario, desactivación de persistencia local heredada y despliegue en el proyecto Vercel existente.

## Criterio de Production

No declarar el sistema listo por tener una URL o build READY. Deben estar verificadas autenticación, permisos, operaciones transaccionales, consistencia de stock, trazabilidad, respaldos/restauración, pruebas automatizadas, variables de entorno y smoke tests de los flujos críticos. No cargar datos productivos ni borrar la fuente heredada antes de demostrar respaldo y restauración.
