import test from 'node:test';
import assert from 'node:assert/strict';
import { resolveBarcode } from '../lib/wms/barcode-resolver.mjs';

test('preserves SKU leading zeroes and matches only the exact string', () => {
  const products = [{ id: 'p1', sku: '001234', barcode: '07512345678903' }];
  assert.equal(resolveBarcode('001234', { products }).kind, 'product');
  assert.equal(resolveBarcode('1234', { products }).kind, 'not-found');
});

test('does not uppercase, trim, strip punctuation, or coerce numeric values', () => {
  const products = [{ id: 'p1', sku: 'ab-01', barcode: '123456' }, { id: 'p2', sku: 123456 }];
  assert.equal(resolveBarcode('AB-01', { products }).kind, 'not-found');
  assert.equal(resolveBarcode(' ab-01 ', { products }).kind, 'not-found');
  assert.equal(resolveBarcode('123456', { products }).kind, 'product');
  assert.equal(resolveBarcode('123456', { products: [{ id: 'numeric-only', sku: 123456 }] }).kind, 'not-found');
});

test('matches Code 128 / EAN payloads as exact barcode strings', () => {
  const products = [{ id: 'p1', sku: 'SKU-01', barcode: '7801234567890' }];
  assert.equal(resolveBarcode('7801234567890', { products }).kind, 'product');
  assert.equal(resolveBarcode('780123456789', { products }).kind, 'not-found');
});

test('matches exact QR and alphanumeric lot-like values only when registered', () => {
  const products = [{ id: 'p1', sku: 'SKU-01', barcode: 'LOT-A9/2026' }];
  assert.equal(resolveBarcode('LOT-A9/2026', { products }).kind, 'product');
  assert.equal(resolveBarcode('LOT-A9-2026', { products }).kind, 'not-found');
});

test('matches lot identifiers exactly and returns the lot category', () => {
  const inventory = [{ id: 'i1', lot: 'LOTE-0007-A' }, { id: 'i2', lot: 'LOTE-0007-A' }];
  assert.equal(resolveBarcode('LOTE-0007-A', { inventory }).kind, 'lot');
  assert.equal(resolveBarcode('LOTE-7-A', { inventory }).kind, 'not-found');
});

test('matches location code including hyphens without normalizing it', () => {
  const locations = [{ id: 'l1', code: '1-2-3', barcode_value: 'LOC-1-2-3' }];
  assert.equal(resolveBarcode('1-2-3', { locations }).kind, 'location');
  assert.equal(resolveBarcode('123', { locations }).kind, 'not-found');
});

test('matches SSCC from nested one-to-one or array relations', () => {
  const inventory = [
    { id: 'i1', wms_logistic_units: [{ sscc: '003456789012345678' }] },
    { id: 'i2', wms_logistic_units: { sscc: '003456789012345678' } },
  ];
  assert.equal(resolveBarcode('003456789012345678', { inventory }).kind, 'pallet');
  assert.equal(resolveBarcode('3456789012345678', { inventory }).kind, 'not-found');
});

test('does not choose a winner when the same exact value identifies different entity types', () => {
  const value = '100200';
  const result = resolveBarcode(value, {
    locations: [{ id: 'l1', code: value }],
    products: [{ id: 'p1', sku: value }],
  });
  assert.deepEqual(result, { kind: 'ambiguous', matches: ['location', 'product'] });
});

test('rejects duplicate product-master matches instead of taking the first', () => {
  const products = [{ id: 'p1', sku: 'DUP-1' }, { id: 'p2', sku: 'DUP-1' }];
  assert.deepEqual(resolveBarcode('DUP-1', { products }), { kind: 'ambiguous', matches: ['product'] });
});

test('unknown and empty codes never produce a match', () => {
  assert.equal(resolveBarcode('NO-SUCH-CODE', {}).kind, 'not-found');
  assert.equal(resolveBarcode('', { products: [{ id: 'p1', sku: '' }] }).kind, 'not-found');
});

test('matches exact product barcode text including leading zeroes', () => {
  const products = [{ id: 'p1', sku: 'SKU-01', barcode: '0007801234567' }];
  assert.equal(resolveBarcode('0007801234567', { products }).kind, 'product');
  assert.equal(resolveBarcode('7801234567', { products }).kind, 'not-found');
});
