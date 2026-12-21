import test from 'node:test';
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
const sql = await readFile(new URL('../supabase/migrations/202612210001_wms_clean_core.sql', import.meta.url), 'utf8');
const page = await readFile(new URL('../app/page.tsx', import.meta.url), 'utf8');
test('clean WMS schema includes warehouse, inventory, traceability and audit entities', () => {
  for (const name of ['wms_warehouses','wms_warehouse_memberships','wms_locations','wms_items','wms_lots','wms_handling_units','wms_stock','wms_receipts','wms_orders','wms_order_lines','wms_movements','wms_audit_log']) assert.ok(sql.toLowerCase().includes('create table if not exists public.' + name));
});
test('SKU is text and stock quantities are guarded', () => {
  assert.ok(sql.toLowerCase().includes('sku text not null unique'));
  assert.ok(sql.toLowerCase().includes('quantity numeric(18,3) not null check(quantity >= 0)'));
  assert.ok(sql.toLowerCase().includes('reserved_quantity <= quantity'));
});
test('warehouse access is checked by authenticated membership and RLS', () => {
  assert.ok(sql.toLowerCase().includes('m.user_id = auth.uid()'));
  assert.ok(sql.toLowerCase().includes('enable row level security'));
  assert.ok(sql.toLowerCase().includes('revoke insert, update, delete on all tables in schema public from anon, authenticated'));
});
test('the UI does not fabricate stock or claim connected services', () => {
  assert.match(page, /Datos no conectados/i);
  assert.match(page, /SIN CONFIGURAR/i);
  assert.match(page, /mobileOpen/);
});
