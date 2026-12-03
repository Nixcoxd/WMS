# WMS Ranchillo — implementación multiusuario (fase inicial)

Esta rama contiene el prompt maestro y una migración SQL fundacional para identidad, almacenes, roles y auditoría.

## Aplicación
- Repositorio: Nixcoxd/WMS
- Rama: feat/wms-innvita-multiuser-audit-20261203
- Proyecto Vercel: wms-ranchillo
- Supabase requerido: proyecto independiente WMS Ranchillo.

## Qué incorpora la migración
- Perfiles vinculados a `auth.users`.
- Almacenes iniciales INSUMOS y and insumos.
- Catálogo de roles de operación.
- Asignación de roles por almacén.
- Encabezados de operaciones, ledger de movimientos y eventos de auditoría.
- RLS habilitado y sin escrituras directas desde clientes autenticados.
- Actor asociado a auth.uid() como requisito de las futuras RPC.

## Advertencias importantes
Esta migración NO debe aplicarse en Vicetagram ni en ningún proyecto compartido. No ha sido ejecutada contra PostgreSQL porque la conexión disponible no ofrece una organización WMS independiente. Tampoco crea un administrador ficticio ni permite escrituras de inventario sin RPC transaccionales.

## Pendiente para activar el servicio
1. Crear/autorizar proyecto Supabase independiente WMS Ranchillo.
2. Revisar y aplicar la migración en ese proyecto.
3. Implementar y probar bootstrap seguro del primer administrador.
4. Implementar RPC transaccionales para recepción, traslados, reservas, picking, despacho, conteo, ajustes y reversas.
5. Añadir cliente SSR de Supabase, login, recuperación, middleware y gestión de usuarios.
6. Migrar localStorage solo tras respaldo, staging y conciliación.
7. Probar políticas RLS con cada rol y concurrencia antes de producción.

No se declara inicio de sesión funcional ni auditoría productiva hasta completar los pasos anteriores.
