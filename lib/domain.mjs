export function calculateAvailable(total, reserved) {
  const t = Number(total);
  const r = Number(reserved);
  if (!Number.isFinite(t) || !Number.isFinite(r) || t < 0 || r < 0 || r > t) {
    throw new RangeError('Stock o reserva fuera de rango');
  }
  return t - r;
}

export function isValidLocation(value) {
  return /^\d+-\d+-\d+$/.test(String(value ?? '').trim());
}

export function isValidSSCC(value) {
  const sscc = String(value ?? '').trim();
  if (!/^\d{18}$/.test(sscc)) return false;
  const digits = sscc.slice(0, 17).split('').reverse().map(Number);
  const sum = digits.reduce((acc, digit, index) => acc + digit * (index % 2 === 0 ? 3 : 1), 0);
  return (10 - (sum % 10)) % 10 === Number(sscc[17]);
}

export function generateSSCC(prefix = '00780', serial = Date.now().toString().slice(-12)) {
  const body = `${String(prefix)}${String(serial).padStart(17 - String(prefix).length, '0').slice(-(17 - String(prefix).length))}`;
  if (!/^\d{17}$/.test(body)) throw new RangeError('El prefijo y correlativo deben formar 17 dígitos');
  const digits = body.split('').reverse().map(Number);
  const sum = digits.reduce((acc, digit, index) => acc + digit * (index % 2 === 0 ? 3 : 1), 0);
  return `${body}${(10 - (sum % 10)) % 10}`;
}

export function normalizeHeader(value) {
  return String(value ?? '').normalize('NFD').replace(/[\u0300-\u036f]/g, '').trim().toLowerCase().replace(/\s+/g, ' ');
}
