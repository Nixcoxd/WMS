export type InventorySourceRow = Record<string, unknown>;
export function buildInventoryExportRows(source:InventorySourceRow[]):Record<string,unknown>[];
export function buildInventorySummary(source:InventorySourceRow[]):{totalRecords:number;distinctSkus:number;totalUnits:number;reservedUnits:number;availableUnits:number;netKg:number;grossKg:number;byWarehouse:{warehouse:string;records:number;totalUnits:number;reservedUnits:number;availableUnits:number;netKg:number;grossKg:number}[]};
