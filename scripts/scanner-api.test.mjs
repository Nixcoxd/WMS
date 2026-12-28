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
