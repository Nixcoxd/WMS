import test from 'node:test';
import assert from 'node:assert/strict';
import { fetchAllPostgrestRows, PostgrestPaginationError } from '../lib/wms/postgrest-pagination.mjs';

const response = (rows, range, status = 206) => new Response(JSON.stringify(rows), {
  status,
  headers: { 'content-type': 'application/json', 'content-range': range },
});

test('empty table returns an empty array without requesting a second page', async () => {
  let calls = 0;
  const rows = await fetchAllPostgrestRows('https://db.test/rest/v1/wms_locations', {}, 1000, async () => {
    calls++;
    return response([], '*/0', 200);
  });
  assert.deepEqual(rows, []);
  assert.equal(calls, 1);
});

test('less than one page stops after the first response', async () => {
  let calls = 0;
  const data = Array.from({ length: 203 }, (_, id) => ({ id }));
  const rows = await fetchAllPostgrestRows('https://db.test/rest/v1/wms_locations', {}, 1000, async () => {
    calls++;
    return response(data, '0-202/203', 200);
  });
  assert.equal(rows.length, 203);
  assert.equal(calls, 1);
});

test('exactly one full page does not request a nonexistent next page', async () => {
  let calls = 0;
  const data = Array.from({ length: 1000 }, (_, id) => ({ id }));
  const rows = await fetchAllPostgrestRows('https://db.test/rest/v1/wms_locations', {}, 1000, async (_url, init) => {
    calls++;
    assert.equal(init.headers.Range, '0-999');
    assert.equal(init.headers.Prefer, 'count=exact');
    return response(data, '0-999/1000');
  });
  assert.equal(rows.length, 1000);
  assert.equal(calls, 1);
});

test('multiple pages use Range without adding a conflicting query-string limit', async () => {
  const first = Array.from({ length: 1000 }, (_, id) => ({ id }));
  const second = Array.from({ length: 203 }, (_, id) => ({ id: id + 1000 }));
  const ranges = [];
  const rows = await fetchAllPostgrestRows('https://db.test/rest/v1/wms_locations?select=*', {}, 1000, async (url, init) => {
    assert.equal(String(url).includes('limit=1000'), false);
    ranges.push(init.headers.Range);
    return ranges.length === 1 ? response(first, '0-999/1203') : response(second, '1000-1202/1203');
  });
  assert.deepEqual(ranges, ['0-999', '1000-1999']);
  assert.equal(rows.length, 1203);
  assert.equal(rows[1202].id, 1202);
});

test('an upstream HTTP 416 is surfaced with its original status and code', async () => {
  await assert.rejects(
    fetchAllPostgrestRows('https://db.test/rest/v1/wms_locations', {}, 1000, async () =>
      new Response(JSON.stringify({ code: 'PGRST103', message: 'Requested range not satisfiable' }), {
        status: 416, headers: { 'content-type': 'application/json' },
      })
    ),
    error => error instanceof PostgrestPaginationError && error.status === 416 && error.code === 'PGRST103'
  );
});

test('invalid JSON and incomplete totals fail instead of returning partial data', async () => {
  await assert.rejects(fetchAllPostgrestRows('https://db.test', {}, 1000, async () =>
    new Response('{bad', { status: 200, headers: { 'content-range': '0-0/1' } })
  ), /JSON inválida/);
  let calls = 0;
  await assert.rejects(fetchAllPostgrestRows('https://db.test', {}, 2, async () => {
    calls++;
    return calls === 1 ? response([{ id: 1 }], '0-0/3', 200) : response([], '1-0/3', 200);
  }), /terminó antes/);
});
