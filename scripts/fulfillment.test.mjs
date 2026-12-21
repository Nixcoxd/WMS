import test from 'node:test';
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
const sql = await readFile(new URL('../supabase/migrations/202612210003_wms_fulfillment_controls.sql', import.meta.url), 'utf8');
test('fulfillment schema covers reservations, waves, dispatch and cycle counts', () => {
  for (const name of ['wms_reservations','wms_pick_waves','wms_pick_tasks','wms_dispatches','wms_dispatch_lines','wms_cycle_counts','wms_cycle_count_lines']) assert.match(sql,new RegExp('create table if not exists public\\.'+name,'i'));
});
test('reservation and dispatch functions lock rows and serialize idempotent calls', () => {
  for (const fn of ['wms_reserve_stock','wms_dispatch_reservation']) {
    const body=sql.match(new RegExp('create or replace function public\\.'+fn+'[\\s\\S]*?end \\$\\$;','i'))?.[0]||'';
    assert.ok(body,'missing '+fn);
    assert.match(body,/pg_advisory_xact_lock/i);
    assert.match(body,/for update/i);
    assert.match(body,/wms_movements/i);
    assert.match(body,/wms_audit_log/i);
  }
});
test('internal handling-unit IDs are explicitly not declared GS1 SSCC', () => {
  assert.match(sql,/identifier_type text not null default 'INTERNAL'/i);
  assert.match(sql,/v_code := 'WMS-UL-'/i);
  assert.match(sql,/values\(p_warehouse_id,v_code,'INTERNAL','OPEN'\)/i);
});
