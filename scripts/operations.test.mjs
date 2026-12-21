import test from 'node:test';
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
const sql = await readFile(new URL('../supabase/migrations/202612210002_wms_transactional_operations.sql', import.meta.url), 'utf8');
test('receiving and transfer use transactions, warehouse role checks and idempotency', () => {
  for (const fn of ['wms_receive_stock','wms_transfer_stock']) {
    const body = sql.match(new RegExp('create or replace function public\\.' + fn + '[\\s\\S]*?\\$\\$;', 'i'))?.[0] || '';
    assert.ok(body, 'missing function ' + fn);
    assert.match(body, /auth\.uid\(\)/i);
    assert.match(body, /private\.wms_has_access/i);
    assert.match(body, /p_idempotency_key/i);
    assert.match(body, /wms_movements/i);
    assert.match(body, /wms_audit_log/i);
  }
});
test('transfer locks source stock and prevents consuming reserved units', () => {
  assert.match(sql, /for update/i);
  assert.match(sql, /v_source\.quantity - v_source\.reserved_quantity/i);
  assert.match(sql, /INSUFFICIENT_AVAILABLE_STOCK/i);
});
test('receipt validates warehouse, item, lot, handling unit and location', () => {
  for (const token of ['RECEIPT_NOT_OPEN','ITEM_NOT_FOUND','LOT_ITEM_MISMATCH','LOCATION_NOT_FOUND','HANDLING_UNIT_NOT_AVAILABLE']) assert.match(sql, new RegExp(token));
});

test('duplicate concurrent requests are serialized by transaction advisory locks', () => {
  assert.equal((sql.match(/pg_advisory_xact_lock\(hashtextextended\(p_idempotency_key, 0\)\)/g) || []).length, 2);
});
