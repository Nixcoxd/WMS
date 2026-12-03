export const WAREHOUSES = ['INSUMOS', 'and insumos'] as const;
export type Warehouse = typeof WAREHOUSES[number];
export const INVENTORY_FIELDS = [
  ['codigoArticulo','Cód. Art.'],['articulo','Artículo'],['ssccPadre','SSCC Padre'],['lote','Lote'],['ubicacion','Ubicación'],['totalUnids','Total Unids'],['reserva','Reserva'],['disponible','Disponible'],['kgNeto','KG Neto'],['sscc','SSCC'],['almacen','Almacén'],['kgBruto','Kg Bruto'],['fechaRecepcion','F. Recep.'],['fechaProduccion','F. Prod.'],['fechaVencimiento','F. Venc.'],['info1','Info1'],['info2','Info2'],['cantEmpaques','Cant Empaques'],['codEmpaque','Cod. Empaque']
] as const;
export type InventoryKey = typeof INVENTORY_FIELDS[number][0];
export type StockItem = Record<InventoryKey, string | number> & { id: string; createdAt: string };
export const emptyStockItem = (): StockItem => ({
  id: crypto.randomUUID(), createdAt: new Date().toISOString(), codigoArticulo:'', articulo:'', ssccPadre:'', lote:'', ubicacion:'', totalUnids:0, reserva:0, disponible:0, kgNeto:0, sscc:'', almacen:'INSUMOS', kgBruto:0, fechaRecepcion:'', fechaProduccion:'', fechaVencimiento:'', info1:'', info2:'', cantEmpaques:0, codEmpaque:''
});
export function normalizeItem(item: Partial<StockItem>): StockItem {
  const base = emptyStockItem();
  const total = Number(item.totalUnids ?? 0);
  const reserva = Number(item.reserva ?? 0);
  const almacen = WAREHOUSES.includes(item.almacen as Warehouse) ? item.almacen as Warehouse : 'INSUMOS';
  return { ...base, ...item, almacen, totalUnids:total, reserva, disponible:Math.max(0,total-reserva), id:item.id || base.id, createdAt:item.createdAt || base.createdAt };
}
export function isValidLocation(value: string) { return /^\d+-\d+-\d+$/.test(value.trim()); }
