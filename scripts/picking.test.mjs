import test from 'node:test';
import assert from 'node:assert/strict';
import {readFile} from 'node:fs/promises';
const migration=await readFile(new URL('../supabase/migrations/20261222180000_wms_controlled_picking_and_final_dispatch.sql',import.meta.url),'utf8');
const enforce=await readFile(new URL('../supabase/migrations/20261222180500_enforce_picking_before_dispatch.sql',import.meta.url),'utf8');
const reviewPermissions=await readFile(new URL('../supabase/migrations/20261222181500_scope_ready_picking_review_permissions.sql',import.meta.url),'utf8');
const component=await readFile(new URL('../components/OrderPicking.tsx',import.meta.url),'utf8');
const scanner=await readFile(new URL('../components/Scanner.tsx',import.meta.url),'utf8');
const api=await readFile(new URL('../app/api/wms/[resource]/route.ts',import.meta.url),'utf8');
const page=await readFile(new URL('../app/page.tsx',import.meta.url),'utf8');
const guide=await readFile(new URL('../components/DispatchGuide.tsx',import.meta.url),'utf8');
test('picking allocations preserve each reserved inventory location and lot',()=>{
 assert.match(migration,/wms_order_picking_allocations/i);
 assert.match(migration,/unique\(order_line_id,inventory_id\)/i);
 assert.match(migration,/movement_type='reservation'/i);
 assert.match(migration,/location_code/);
});
test('picking is a controlled state transition with operator and shortage audit',()=>{
 assert.match(migration,/status='picking'/i);
 assert.match(migration,/then 'ready'::public\.wms_order_status/i);
 assert.match(migration,/MOTIVO_OBLIGATORIO_POR_FALTANTE/);
 assert.match(migration,/performed_by=v_user/);
 assert.match(migration,/wms_audit\('picking\.save'/i);
});
test('picking cannot decrement stock; dispatch alone decrements picked and releases unpicked',()=>{
 const save=migration.slice(migration.indexOf('create or replace function public.wms_save_order_picking'),migration.indexOf('create or replace function public.wms_confirm_order_dispatch'));
 assert.doesNotMatch(save,/set total_units=total_units-/i);
 const dispatch=migration.slice(migration.indexOf('create or replace function public.wms_confirm_order_dispatch'));
 assert.match(dispatch,/total_units=total_units-v_alloc\.picked_quantity/i);
 assert.match(dispatch,/reserved_units=reserved_units-v_alloc\.reserved_quantity/i);
 assert.match(dispatch,/values\('dispatch'/i);
 assert.match(dispatch,/values\('release'/i);
});
test('final dispatch is locked, idempotent and stores immutable requested and delivered snapshots',()=>{
 assert.match(migration,/where id=p_order_id for update/i);
 assert.match(migration,/if v_order\.status='dispatched' then/i);
 assert.match(migration,/requested_lines=coalesce\(requested_lines,lines\)/i);
 assert.match(migration,/delivered_quantity/);
 assert.match(migration,/dispatched_by=v_user/);
 assert.match(enforce,/wms_confirm_order_dispatch\(oid,null\)/i);
 assert.match(enforce,/revoke all on function public\.wms_dispatch_order_role_legacy/i);
});
test('API authorizes the three picking and dispatch operations',()=>{
 assert.match(api,/picking\.prepare/);
 assert.match(api,/picking\.confirm/);
 assert.match(api,/dispatches\.confirm/);
 assert.match(api,/wms_start_order_picking/);
 assert.match(api,/wms_save_order_picking/);
 assert.match(api,/wms_confirm_order_dispatch/);assert.match(api,/inventory:\['inventory\.view','picking\.view','picking\.prepare','picking\.confirm','movements\.transfer'\]/);assert.match(api,/locations:\['locations\.view','locations\.create','receipts\.create','picking\.prepare','picking\.confirm','movements\.transfer'\]/);
});
test('orders UI exposes preparation, continuation, review and definitive guide',()=>{
 assert.match(page,/Preparar pedido/);
 assert.match(page,/Continuar picking/);
 assert.match(page,/Revisar y confirmar despacho/);
 assert.match(page,/Ver guía definitiva/);
});
test('scanner reports camera and USB/Bluetooth reads into picking validation',()=>{
 assert.match(scanner,/onScan\?\.\(normalized\)/);
 assert.match(component,/onScan/);
 assert.match(component,/location_code/);
 assert.match(component,/setActiveAllocation/);
});
test('final printable guide shows delivered quantities only and totals delivered units',()=>{
 assert.doesNotMatch(guide,/CANTIDAD SOLICITADA/);
 assert.match(guide,/CANTIDAD ENTREGADA/);
 assert.match(guide,/delivered_quantity/);
 assert.match(guide,/lines\.reduce\(\(sum,line\)=>sum\+Number\(line\.delivered_quantity\?\?line\.picked_quantity\?\?0\),0\)/);
});

test('ready-order review requires dispatch permission while new picking requires picking permission',()=>{assert.match(reviewPermissions,/v_order\.status='ready'[\s\S]*?wms_require_permission\('dispatches\.confirm'\)/i);assert.match(reviewPermissions,/wms_require_permission\('picking\.prepare'\)/i);assert.match(api,/permissions\?\.\['dispatches\.confirm'\]===true/);});
