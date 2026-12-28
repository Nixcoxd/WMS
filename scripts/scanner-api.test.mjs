import test from 'node:test';
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';

const route = await readFile(new URL('../app/api/wms/[resource]/route.ts', import.meta.url), 'utf8');

test('inventory, products and locations are fetched in bounded pages instead of truncated fixed limits', () => {
  assert.match(route, /\['inventory','products','locations'\]\.includes\(resource\)/);
  assert.match(route, /const pageSize=1000/);
  assert.match(route, /Range:\x60\$\{offset\}-\$\{offset\+pageSize-1\}\x60/);
  assert.match(route, /if\(batch\.length<pageSize\)break/);
  assert.doesNotMatch(route, /wms_inventory\?select=[^'\n]*&limit=500,/);
});

test('inventory API propagates page failures instead of returning a partial result as complete', () => {
  assert.match(route, /if\(!page\.ok\)/);
  assert.match(route, /No se pudieron consultar todos los registros del WMS/);
});

test('inventory reads stay authenticated and permission-checked before pagination', () => {
  assert.match(route, /const c=await client\(req\)/);
  assert.match(route, /readPermissions\[resource\]/);
  assert.match(route, /inventory\.view/);
});

test('product import reads the real barcode column and preserves exact payload text', async () => {
  const importer = await readFile(new URL('../app/api/wms/import/route.ts', import.meta.url), 'utf8');
  const ui = await readFile(new URL('../components/ExcelImport.tsx', import.meta.url), 'utf8');
  const migration = await readFile(new URL('../supabase/migrations/20261228100000_wms_product_barcode_lookup.sql', import.meta.url), 'utf8');
  assert.match(migration, /add column if not exists barcode text/i);
  assert.match(migration, /create unique index/i);
  assert.match(importer, /description,barcode,net_kg_per_unit/);
  assert.match(importer, /barcodeBySku/);
  assert.match(importer, /products\.find\(p=>p\.barcode===barcode/);
  assert.match(ui, /ean 13/);
  assert.match(ui, /x\.barcode=String\(x\.barcode\?\?'\'\)/);
});

test('scanner product result renders barcode, quantities, reservations and weights', async () => {
  const scanner = await readFile(new URL('../components/Scanner.tsx', import.meta.url), 'utf8');
  assert.match(scanner, /EAN\/UPC \{s\(product\.barcode\)/);
  assert.match(scanner, /Disponible \{s\(Number\(row\.total_units/);
  assert.match(scanner, /Neto \{s\(row\.net_kg\)/);
  assert.match(scanner, /Bruto \{s\(row\.gross_kg\)/);
});

test('scanner RLS exposes related master records to the same operational read permissions as its API', async () => {
  const policies = await readFile(new URL('../supabase/migrations/20261228103000_wms_scanner_related_read_policies.sql', import.meta.url), 'utf8');
  for (const table of ['wms_inventory','wms_products','wms_locations','wms_warehouses','wms_logistic_units']) {
    assert.match(policies, new RegExp('create policy '+table+'_permission_read', 'i'));
  }
  for (const permission of ['inventory.view','picking.view','picking.prepare','picking.confirm','movements.transfer']) {
    assert.ok(policies.includes(`public.wms_has_permission('${permission}')`));
  }
});

test('WMS read and export endpoints share exact-count pagination and never combine Range with limit=1000', () => {
  assert.match(route, /fetchAllPostgrestRows\(new URL\('\/rest\/v1\/'\+path,c\.url\),c\.headers,1000\)/);
  assert.match(route, /fetchAllPostgrestRows\(new URL\('\/rest\/v1\/'\+exportPath,c\.url\),c\.headers,1000\)/);
  assert.doesNotMatch(route, /\/rest\/v1\/['"]\+path\+'&limit='/);
  assert.doesNotMatch(route, /Range:\x60\$\{offset\}-\$\{offset\+pageSize-1\}\x60/);
});

test('GET API does not misreport PostgREST or network errors as expired sessions', () => {
  assert.match(route, /e instanceof PostgrestPaginationError\?e\.status/);
  assert.match(route, /message==='Sesión no válida'\?401/);
  assert.match(route, /message==='Cuenta WMS inactiva'\?403/);
});
