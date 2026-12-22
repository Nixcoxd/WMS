export type InventorySourceRow = Record<string, any>;
const relation=(value:any)=>Array.isArray(value)?value[0]??null:value??null;
const clean=(value:any)=>value===null||value===undefined?'':value;
const number=(value:any)=>Number.isFinite(Number(value))?Number(value):0;
const dateValue=(value:any)=>{if(!value)return '';if(value instanceof Date)return value;const raw=String(value);const date=/^\d{4}-\d{2}-\d{2}$/.test(raw)?new Date(raw+'T12:00:00'):new Date(raw);return Number.isNaN(date.getTime())?'':date;};
const unitValue=(row:InventorySourceRow,product:InventorySourceRow)=>{const value=row.unit_of_measure??row.uom??product.base_uom??product.uom;if(value)return value;const info=String(row.info2??'').trim();return /^(UN|UND|UNIDAD(?:ES)?|KG|G|LT|L|MT|M)$/i.test(info)?info:'';};
export function buildInventoryExportRows(source:InventorySourceRow[]){
 return source.map(row=>{const product=relation(row.wms_products)||{};const warehouse=relation(row.wms_warehouses)||{};const location=relation(row.wms_locations)||{};const logistic=relation(row.wms_logistic_units)||{};const total=number(row.total_units);const reserved=number(row.reserved_units);return {
  'Código artículo':String(clean(product.sku)),
  'Descripción':clean(product.description),
  'Bodega':clean(warehouse.name)||clean(warehouse.code),
  'Ubicación':clean(location.code),
  'SSCC':String(clean(logistic.sscc)),
  'Lote':String(clean(row.lot)),
  'Total unidades':total,
  'Unidades reservadas':reserved,
  'Disponible':total-reserved,
  'Unidad de medida':unitValue(row,product),
  'KG neto':number(row.net_kg),
  'KG bruto':number(row.gross_kg),
  'Fecha recepción':dateValue(row.received_on),
  'Fecha fabricación':dateValue(row.manufactured_on),
  'Fecha vencimiento':dateValue(row.expires_on),
  'Información 1':clean(row.info1),
  'Información 2':clean(row.info2),
  'Cantidad de empaques':number(row.package_count),
  'Código de empaque':clean(row.package_code)||clean(product.package_code)
 };});
}
export function buildInventorySummary(source:InventorySourceRow[]){
 const by=new Map<string,{warehouse:string;records:number;totalUnits:number;reservedUnits:number;availableUnits:number;netKg:number;grossKg:number}>();
 let totalUnits=0,reservedUnits=0,netKg=0,grossKg=0;
 const skus=new Set<string>();
 for(const row of source){const p=relation(row.wms_products)||{};const w=relation(row.wms_warehouses)||{};const warehouse=String(w.name||w.code||'Sin bodega');const total=number(row.total_units),reserved=number(row.reserved_units),net=number(row.net_kg),gross=number(row.gross_kg);totalUnits+=total;reservedUnits+=reserved;netKg+=net;grossKg+=gross;if(p.sku!==null&&p.sku!==undefined&&String(p.sku)!=='')skus.add(String(p.sku));const item=by.get(warehouse)||{warehouse,records:0,totalUnits:0,reservedUnits:0,availableUnits:0,netKg:0,grossKg:0};item.records++;item.totalUnits+=total;item.reservedUnits+=reserved;item.availableUnits+=total-reserved;item.netKg+=net;item.grossKg+=gross;by.set(warehouse,item);}
 return {totalRecords:source.length,distinctSkus:skus.size,totalUnits,reservedUnits,availableUnits:totalUnits-reservedUnits,netKg,grossKg,byWarehouse:[...by.values()].sort((a,b)=>a.warehouse.localeCompare(b.warehouse,'es'))};
}
