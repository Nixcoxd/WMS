# WMS Ranchillo 2.0 — reconstrucción limpia

Aplicación WMS mobile-first reconstruida desde una base limpia. Arquitectura objetivo: Next.js, PostgreSQL/Supabase independiente, autenticación, RBAC, inventario transaccional, trazabilidad por lote/SSCC y auditoría.

## Desarrollo
- Node.js 22
- `npm ci`
- `npm run dev`
- `npm test`
- `npm run lint`
- `npm run build`

## Variables de entorno
Configurar únicamente en el proyecto WMS de Vercel:
- `NEXT_PUBLIC_SUPABASE_URL`
- `NEXT_PUBLIC_SUPABASE_ANON_KEY`

No conectar este sistema a la organización/proyecto Supabase de Vicetagram. Hasta que exista un backend WMS propio, la interfaz muestra estado de configuración y no simula persistencia multiusuario.

## Datos heredados
La carga heredada se conserva intacta como respaldo en `backups/legacy/stock-insumos.json.gz`. No se importa ni se borra automáticamente. Su eventual eliminación requiere comprobar restauración en el backend WMS.

## Módulos
Maestros, almacenes/ubicaciones, recepción, inventario por lote y unidad logística, movimientos, conteo, reposición, picking, despacho, SSCC, informes, usuarios/roles y auditoría.
