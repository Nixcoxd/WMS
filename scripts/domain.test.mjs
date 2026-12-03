import test from 'node:test';
import assert from 'node:assert/strict';
import { calculateAvailable, generateSSCC, isValidLocation, isValidSSCC, normalizeHeader } from '../lib/domain.mjs';

test('available stock subtracts partial reservations', () => {
  assert.equal(calculateAvailable(100, 25), 75);
});
test('available stock rejects reservation above total', () => {
  assert.throws(() => calculateAvailable(10, 11), RangeError);
});
test('location format is aisle-column-level', () => {
  assert.equal(isValidLocation('3-2-1'), true);
  assert.equal(isValidLocation('3/2/1'), false);
});
test('SSCC validates 18 digits and GS1 check digit', () => {
  assert.equal(isValidSSCC('000123456000000012'), true);
  assert.equal(isValidSSCC('000123456000000013'), false);
  assert.equal(isValidSSCC('123'), false);
});
test('Excel headers normalize accents and whitespace', () => {
  assert.equal(normalizeHeader('  Cód.   Art. '), 'cod. art.');
  assert.equal(normalizeHeader('Almacén'), 'almacen');
});

test('generated SSCC has valid GS1 check digit', () => {
  const sscc = generateSSCC('00780', '123456789012');
  assert.equal(sscc.length, 18);
  assert.equal(isValidSSCC(sscc), true);
});
