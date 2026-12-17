const isObject = value => value !== null && typeof value === "object" && !Array.isArray(value);

/** Validate a complete WMS v1 backup before any application state is replaced. */
export function validateWmsBackup(value) {
  if (!isObject(value) || value.version !== 1) throw new Error("Versión de respaldo WMS no compatible");
  if (!Array.isArray(value.items) || !Array.isArray(value.moves)) throw new Error("El respaldo debe incluir inventario y movimientos");
  if (value.guides !== undefined && !Array.isArray(value.guides)) throw new Error("Historial de guías inválido");
  if (value.issuer !== undefined && !isObject(value.issuer)) throw new Error("Datos del emisor inválidos");
  if (value.operatorName !== undefined && typeof value.operatorName !== "string") throw new Error("Operador inválido");
  if (value.domainState !== undefined) {
    const state = value.domainState;
    if (!isObject(state) || state.version !== 1 || !isObject(state.state)) throw new Error("Estado del motor WMS inválido");
    for (const key of ["stock", "reservations", "movements", "audit", "operations"]) {
      if (!Array.isArray(state.state[key])) throw new Error(`Historial del motor WMS inválido: ${key}`);
    }
    for (const [index, row] of state.state.stock.entries()) {
      if (!isObject(row) || typeof row.sku !== "string" || !row.sku.trim() || !Number.isFinite(Number(row.quantity)) || Number(row.quantity) < 0 || !Number.isFinite(Number(row.reserved ?? 0)) || Number(row.reserved ?? 0) < 0 || Number(row.reserved ?? 0) > Number(row.quantity)) {
        throw new Error(`Saldo del motor WMS inválido en fila ${index + 1}`);
      }
    }
    for (const [index, operation] of state.state.operations.entries()) {
      if (!isObject(operation) || typeof operation.idempotencyKey !== "string" || !operation.idempotencyKey || typeof operation.type !== "string") {
        throw new Error(`Operación del motor WMS inválida en fila ${index + 1}`);
      }
    }
    const balanceMap = rows => {
      const map = new Map();
      for (const row of rows) {
        const warehouse = row.warehouse === "and insumos" ? "AND_INSUMOS" : row.warehouse ?? row.almacen ?? "";
        const key = [row.sku ?? row.codigoArticulo, warehouse, row.location ?? row.ubicacion, row.lot ?? row.lote ?? "", row.sscc ?? ""].map(String).join("|");
        const current = map.get(key) ?? { quantity: 0, reserved: 0 };
        current.quantity += Number(row.quantity ?? row.totalUnids ?? 0);
        current.reserved += Number(row.reserved ?? row.reserva ?? 0);
        map.set(key, current);
      }
      return map;
    };
    const itemBalances = balanceMap(value.items);
    const domainBalances = balanceMap(state.state.stock);
    if (itemBalances.size !== domainBalances.size) throw new Error("El respaldo no coincide entre inventario y motor WMS");
    for (const [key, balance] of itemBalances) {
      const domain = domainBalances.get(key);
      if (!domain || domain.quantity !== balance.quantity || domain.reserved !== balance.reserved) {
        throw new Error("El respaldo no coincide entre inventario y motor WMS");
      }
    }
  }

  for (const [index, item] of value.items.entries()) {
    if (!isObject(item)) throw new Error(`Registro de inventario inválido en fila ${index + 1}`);
    if (item.codigoArticulo === undefined || item.codigoArticulo === null || String(item.codigoArticulo).trim() === "") throw new Error(`SKU ausente en fila ${index + 1}`);
    if (typeof item.codigoArticulo !== "string") throw new Error(`El SKU debe conservarse como texto en fila ${index + 1}`);
    if (typeof item.articulo !== "string" || !item.articulo.trim()) throw new Error(`Descripción ausente en fila ${index + 1}`);
    const total = Number(item.totalUnids), reserved = Number(item.reserva ?? 0);
    if (!Number.isFinite(total) || total < 0 || !Number.isFinite(reserved) || reserved < 0 || reserved > total) throw new Error(`Cantidades inválidas en fila ${index + 1}`);
  }
  for (const [index, move] of value.moves.entries()) {
    if (!isObject(move) || typeof move.id !== "string" || typeof move.type !== "string" || typeof move.sku !== "string" || !Number.isFinite(Number(move.qty))) throw new Error(`Movimiento inválido en fila ${index + 1}`);
  }
  const guides = value.guides ?? [];
  for (const [index, guide] of guides.entries()) {
    if (!isObject(guide) || typeof guide.number !== "string" || !Array.isArray(guide.lines)) throw new Error(`Guía inválida en fila ${index + 1}`);
  }
  const issuer = value.issuer ?? {};
  for (const key of ["name", "rut", "address", "phone", "email"]) {
    if (issuer[key] !== undefined && typeof issuer[key] !== "string") throw new Error(`Campo del emisor inválido: ${key}`);
  }
  return {
    version: 1,
    items: value.items,
    moves: value.moves,
    guides,
    issuer: { name: "", rut: "", address: "", phone: "", email: "", ...issuer },
    operatorName: value.operatorName ?? "",
    domainState: value.domainState ?? null,
  };
}
