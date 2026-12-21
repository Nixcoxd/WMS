import test from 'node:test';
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';

const sql = await readFile(new URL('../supabase/migrations/20261203000100_identity_roles_audit.sql', import.meta.url), 'utf8');

test('admin helper is scoped to the authenticated active user', () => {
  const helper = sql.match(/create or replace function public\.is_wms_admin\(\)[\s\S]*?\$\$;/i)?.[0] || '';
  assert.match(helper, /security definer/i);
  assert.match(helper, /uwr\.user_id = auth\.uid\(\)/i);
  assert.match(helper, /p\.is_active/i);
  assert.match(helper, /uwr\.revoked_at is null/i);
  assert.match(sql, /revoke all on function public\.is_wms_admin\(\) from public/i);
  assert.match(sql, /grant execute on function public\.is_wms_admin\(\) to authenticated/i);
});

test('admin RLS policies use the non-recursive helper', () => {
  for (const policy of ['profiles_read_self_or_admin', 'assignments_read_self_or_admin', 'audit_read_self_or_admin']) {
    const statement = sql.match(new RegExp('create policy ' + policy + '[\\s\\S]*?;','i'))?.[0] || '';
    assert.ok(statement, 'missing policy: ' + policy);
    assert.match(statement, /public\.is_wms_admin\(\)/i);
    assert.doesNotMatch(statement, /from public\.user_warehouse_roles/i);
  }
});

test('identity and audit tables enable RLS and deny direct client writes', () => {
  for (const table of ['profiles','warehouses','app_roles','user_warehouse_roles','operations','inventory_movements','audit_events']) {
    assert.match(sql, new RegExp('alter table public\\.' + table + ' enable row level security', 'i'));
  }
  assert.match(sql, /revoke insert, update, delete[\\s\\S]*?from anon, authenticated/i);
});
