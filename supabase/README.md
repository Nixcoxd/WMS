# Provisionamiento WMS independiente

**No conectes este repositorio al proyecto Supabase de Vicetagram.** Crea una organización y un proyecto Supabase separados para WMS Ranchillo. Mientras esa organización no exista, las migraciones permanecen versionadas aquí y no se aplican a ningún proyecto.

## Orden de migraciones
1. `migrations/202612210001_wms_clean_core.sql`
2. `migrations/202612210002_wms_transactional_operations.sql`
3. `migrations/202612210003_wms_fulfillment_controls.sql`
4. `migrations/202612210004_wms_counts_dispatch.sql`

Aplicar en orden desde Supabase CLI o SQL Editor sobre la base WMS vacía. Revisar los resultados de cada transacción antes de continuar.

## Primer administrador
1. Crear el primer usuario desde Supabase Auth.
2. Sustituir el UUID de ejemplo en `bootstrap/first-warehouse.sql` por el UUID de ese usuario.
3. Ejecutar el bootstrap una sola vez en la base WMS independiente.
4. Verificar que el usuario puede leer el almacén y que usuarios sin membresía no pueden leerlo.

## Variables de Vercel
Configurar en el proyecto existente `wms-ranchillo` y solo en ese proyecto:
- `NEXT_PUBLIC_SUPABASE_URL`
- `NEXT_PUBLIC_SUPABASE_ANON_KEY`

No colocar la service role key en variables públicas ni en el navegador. La app no debe funcionar como sistema multiusuario hasta completar este provisionamiento.

## Identificadores de unidades logísticas
Como no existe prefijo GS1 autorizado, las etiquetas se generan como identificadores internos `WMS-UL-...`. No son SSCC GS1 y no deben presentarse como tales.
