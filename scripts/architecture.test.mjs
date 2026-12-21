import test from 'node:test';
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
const sql = await readFile(new URL('../supabase/migrations/202612210001_wms_clean_core.sql', import.meta.url), 'utf8');
const page = await readFile(new URL('../app/page.tsx', import.meta.url), 'utf8');
test('clean WMS schema includes warehouse, inventory, traceability and audit entities', () => {
  for (const name of ['wms_warehouses','wms_warehouse_memberships','wms_locations','wms_items','wms_lots','wms_handling_units','wms_stock','wms_receipts','wms_orders','wms_order_lines','wms_movements','wms_audit_log']) assert.match(sql, new RegExp('create table if not exists public\\\\.' + name, 'i'));
});
test('SKU is text and stock quantities are guarded', () => {
  assert.match(sql, /sku text not null unique/i);
  assert.match(sql, /quantity numeric\\(18,3\\) not null check\\(quantity >= 0\\)/i);
  assert.match(sql, /reserved_quantity <= quantity/i);
});
test('warehouse access is checked by authenticated membership and RLS', () => {
  assert.match(sql, /m\\.user_id = auth\\.uid\\(\\)/i);
  assert.match(sql, /enable row level security/i);
  assert.match(sql, /revoke insert, update, delete on all tables in schema public from anon, authenticated/i);
});
test('the UI does not fabricate stock or claim connected services', () => {
  assert.match(page, /Datos no conectados/i);
  assert.match(page, /SIN CONFIGURAR/i);
  assert.match(page, /mobileOpen/);
});
