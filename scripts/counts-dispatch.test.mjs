import test from 'node:test';
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
const sql = await readFile(new URL('../supabase/migrations/202612210004_wms_counts_dispatch.sql', import.meta.url), 'utf8');
test('cycle count line and closure enforce role, locks and reserved-stock guard', () => {
  assert.match(sql,/wms_record_cycle_count_line/i);
  assert.match(sql,/wms_close_cycle_count/i);
  assert.match(sql,/for update/i);
  assert.match(sql,/SUPERVISOR_REQUIRED/i);
  assert.match(sql,/COUNT_BELOW_RESERVED_QUANTITY/i);
  assert.match(sql,/wms_movements/i);
  assert.match(sql,/wms_audit_log/i);
});
test('dispatch confirmation requires a loading dispatch with lines and supervisor role', () => {
  const body=sql.match(/create or replace function public\.wms_confirm_dispatch[\s\S]*?end \$\$;/i)?.[0]||'';
  assert.ok(body);
  assert.match(body,/status <> 'LOADING'/i);
  assert.match(body,/DISPATCH_EMPTY/i);
  assert.match(body,/SUPERVISOR_REQUIRED/i);
  assert.match(body,/DISPATCHED/i);
});
