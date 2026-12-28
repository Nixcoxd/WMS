export type BarcodeResolutionKind =
  | 'location'
  | 'pallet'
  | 'lot'
  | 'product'
  | 'ambiguous'
  | 'not-found';

export interface BarcodeResolverRow {
  [key: string]: unknown;
}

export interface BarcodeResolverData {
  locations?: BarcodeResolverRow[];
  inventory?: BarcodeResolverRow[];
  products?: BarcodeResolverRow[];
}

export interface BarcodeResolution {
  kind: BarcodeResolutionKind;
  matches: string[];
}

export function resolveBarcode(
  value: string,
  data?: BarcodeResolverData
): BarcodeResolution;
