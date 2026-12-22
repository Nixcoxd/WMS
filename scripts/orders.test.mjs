import test from 'node:test';
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';

const migration = await readFile(new URL('../supabase/migrations/20261222170000_wms_autonomous_orders_lot_specific_reservations.sql', import.meta.url), 'utf8');
const followup = await readFile(new URL('../supabase/migrations/20261222172000_wms_order_consolidation_and_cancellation.sql', import.meta.url), 'utf8');
const page = await readFile(new URL('../app/page.tsx', import.meta.url), 'utf8');
const api = await readFile(new URL('../app/api/wms/[resource]/route.ts', import.meta.url), 'utf8');
const lotsApi = await readFile(new URL('../app/api/wms/order-lots/route.ts', import.meta.url), 'utf8');

test('orders receive a persistent autonomous PostgreSQL number and fixed destination', () => {
  assert.match(migration, /create sequence if not exists public\.wms_order_no_seq/i);
  assert.match(migration, /nextval\('public\.wms_order_no_seq'/i);
  assert.match(migration, /'PLANTA DE LAMINADO'/);
  assert.match(migration, /wms_orders_order_no_key/);
});

test('lot availability is queried by product and source warehouse, returning only positive available balances', () => {
  assert.match(migration, /wms_order_lot_availability/i);
  assert.match(migration, /sum\(i\.total_units-i\.reserved_units\)/i);
  assert.match(migration, /having sum\(i\.total_units-i\.reserved_units\)>0/i);
  assert.match(lotsApi, /wms_order_lot_availability/);
  assert.match(page, /Lote disponible<select required/);
});

test('reservation is atomic, explicitly lot-scoped, and locks stock rows', () => {
  assert.match(migration, /wms_create_order_with_reservations/i);
  assert.match(migration, /for update/i);
  assert.match(migration, /i\.lot=v_lot/i);
  assert.match(migration, /reserved_units=reserved_units\+v_take/i);
  assert.match(migration, /wms_movements/i);
  assert.match(api, /wms_create_order_with_reservations/);
});

test('repeated SKU and lot lines are consolidated and canceled orders release reserved stock', () => {
  assert.match(followup, /group by product_id,lot/i);
  assert.match(followup, /wms_cancel_order/i);
  assert.match(followup, /movement_type='release'/i);
  assert.match(followup, /status='cancelled'/i);
  assert.match(api, /wms_cancel_order/);
});

test('order form never asks the operator to type an order number', () => {
  assert.doesNotMatch(page, /name:'order_no',label:'N° pedido'/);
  assert.match(page, /Se genera automáticamente al confirmar/);
  assert.match(page, /Añadir artículo/);
});
