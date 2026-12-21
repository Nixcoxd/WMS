# Provisionamiento WMS Ranchillo

## Proyecto Supabase independiente confirmado

El proyecto WMS ya existe. No crear otro proyecto ni usar Vicetagram.

- Organización: Nixcoxd's Org
- Proyecto: WMS RANCHILLO
- Project Ref: `nvsfaajadynyefzbhnss`
- URL: `https://nvsfaajadynyefzbhnss.supabase.co`
- Región: `us-east-1`
- Rama: `main`
- Entorno: Production
- Estado mostrado en el Dashboard del usuario: Healthy

La integración MCP conectada a esta sesión devuelve un error de permisos al consultar este proyecto. Ese error es una limitación de autorización de la conexión, no evidencia de que el proyecto no exista. No se debe sustituir por el proyecto de Vicetagram.

## Orden de migraciones

1. `migrations/202612210001_wms_clean_core.sql`
2. `migrations/202612210002_wms_transactional_operations.sql`
3. `migrations/202612210003_wms_fulfillment_controls.sql`
4. `migrations/202612210004_wms_counts_dispatch.sql`

Antes de aplicar:
- Verificar migraciones existentes en el proyecto WMS.
- Confirmar que no hay datos operativos que deban preservarse o que existe respaldo verificable.
- Revisar SQL, RLS, grants, funciones y políticas.
- Aplicar en orden y validar cada fase.
- No ejecutar estas migraciones contra Vicetagram.

## Primer administrador

1. Crear el primer usuario desde Supabase Auth.
2. Obtener su UUID real.
3. Sustituir el UUID de ejemplo en `bootstrap/first-warehouse.sql`.
4. Ejecutar el bootstrap una sola vez en el proyecto WMS.
5. Verificar acceso al almacén y aislamiento de usuarios sin membresía.

## Variables de Vercel

Proyecto: `wms-ranchillo` (team `nixco`).

Ya se configuró `NEXT_PUBLIC_SUPABASE_URL` en Preview, Production y Development con el endpoint WMS correcto.

Pendiente configurar `NEXT_PUBLIC_SUPABASE_ANON_KEY` (o publishable key compatible) desde una credencial del proyecto WMS. No introducir claves de Vicetagram. No colocar la service role key en el navegador ni en variables `NEXT_PUBLIC_`.

La aplicación no debe habilitar operaciones multiusuario hasta verificar Auth, RLS, migraciones y membresías.

## Identificadores de unidades logísticas

Como no existe prefijo GS1 autorizado, las etiquetas se generan como identificadores internos `WMS-UL-...`. No son SSCC GS1 y no deben presentarse como tales.
