import test from 'node:test';
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';

const migration = await readFile(new URL('../supabase/migrations/20261223170000_wms_reallocation_integrity.sql', import.meta.url), 'utf8');
const api = await readFile(new URL('../app/api/wms/[resource]/route.ts', import.meta.url), 'utf8');
const ui = await readFile(new URL('../components/Reallocation.tsx', import.meta.url), 'utf8');

test('reallocation RPC persists notes and keeps old five-argument callers compatible', () => {
  assert.match(migration, /wms_transfer_stock\([\s\S]*p_notes text/i);
  assert.match(migration, /notes, performed_by/i);
  assert.match(api, /p_notes:typeof body\.notes/);
});

test('reallocation serializes idempotency and locks source stock', () => {
  assert.match(migration, /pg_advisory_xact_lock\(hashtextextended\(idem, 0\)\)/i);
  assert.match(migration, /for update/i);
  assert.match(migration, /INSUFFICIENT_AVAILABLE_STOCK/i);
});

test('partial logistic-unit moves create a child SSCC without reusing the parent SSCC', () => {
  assert.match(migration, /wms_next_internal_sscc\(\)/i);
  assert.match(migration, /sscc_parent_id/i);
  assert.match(migration, /src\.logistic_unit_id/i);
});

test('destination must be active and belong to the selected warehouse', () => {
  assert.match(migration, /wms_locations[\s\S]*id = tl and warehouse_id = tw and active/i);
  assert.match(migration, /wms_warehouses[\s\S]*id = tw and active/i);
});

test('UI preserves reserved stock and submits the operator notes', () => {
  assert.match(ui, /Number\\\(row\\.total_units \\|\\| 0\\\)\\s\\*-\\s\\*Number\\\(row\\.reserved_units \\|\\| 0\\\)/);
  assert.match(ui, /notes: notes\.trim\(\) \|\| null/);
  assert.match(ui, /Confirmar reubicación/);
});
