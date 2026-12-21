# Reinicio WMS Ranchillo desde cero

La rama `rebuild/wms-enterprise-20261221` reemplaza el árbol de aplicación anterior por una base nueva. La historia Git se conserva para auditoría y rollback; no se reescribe el historial del repositorio.

El archivo de inventario heredado se conserva en `backups/legacy/stock-insumos.json.gz`. No se importa ni se destruye hasta que exista una instancia WMS independiente y una restauración validada.

La migración `202612210001_wms_clean_core.sql` define los fundamentos de multi-almacén, usuarios, membresías, roles, maestros, lotes, unidades logísticas, stock, recepción, pedidos, movimientos y auditoría. Las escrituras directas están bloqueadas hasta que se incorporen RPC transaccionales con idempotencia.

La autenticación usa endpoints del servidor que hablan con Supabase Auth mediante HTTPS y guardan el access token en cookie HttpOnly. Requiere configurar las variables del proyecto WMS, nunca las credenciales de Vicetagram.
