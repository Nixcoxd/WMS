import test from 'node:test';
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
const migration=await readFile(new URL('../supabase/migrations/20261222160000_wms_dispatch_guides_on_order_creation.sql',import.meta.url),'utf8');
const statusMigration=await readFile(new URL('../supabase/migrations/20261222161000_wms_dispatch_guide_status_sync.sql',import.meta.url),'utf8');
const component=await readFile(new URL('../components/DispatchGuide.tsx',import.meta.url),'utf8');
const page=await readFile(new URL('../app/page.tsx',import.meta.url),'utf8');
const api=await readFile(new URL('../app/api/wms/[resource]/route.ts',import.meta.url),'utf8');
const css=await readFile(new URL('../app/globals.css',import.meta.url),'utf8');
test('one immutable dispatch guide is stored per order with a unique sequence number',()=>{assert.match(migration,/wms_dispatch_guide_no_seq/i);assert.match(migration,/order_id uuid not null unique/i);assert.match(migration,/guide_no text not null unique/i);assert.match(migration,/wms_dispatch_guides_permission_read/i);});
test('guide snapshot captures SKU, description, lot and exact line quantity',()=>{for(const field of ['sku','description','lot','quantity'])assert.match(migration,new RegExp("'"+field+"'",'i'));assert.match(migration,/jsonb_agg/i);assert.match(migration,/total_quantity/i);});
test('order reservation transaction creates or reuses its guide atomically',()=>{assert.match(migration,/wms_create_dispatch_guide_for_order\(v_order_id\)/i);assert.match(migration,/'guide',v_guide/i);assert.match(migration,/pg_advisory_xact_lock/i);});
test('orders API returns the persistent guide relation and UI exposes view and print',()=>{assert.match(api,/wms_dispatch_guides\(\*\)/);assert.match(page,/Ver guía de despacho/);assert.match(component,/window\.print\(\)/);assert.match(component,/CANTIDAD A ENTREGAR/);});
test('print layout targets A4 and excludes application controls',()=>{assert.match(css,/@page\s*\{\s*size:\s*A4 portrait/i);assert.match(css,/dispatch-guide-actions\{[^}]*display:none/i);});

test('guide status follows cancellation and completed dispatch without touching quantities',()=>{assert.match(statusMigration,/after update of status on public\.wms_orders/i);assert.match(statusMigration,/'cancelled','dispatched'/i);assert.match(component,/DESPACHADO/);});

test('guide component types persisted line snapshots before rendering',()=>{assert.match(component,/const lines:GuideLine\[\]/);});
