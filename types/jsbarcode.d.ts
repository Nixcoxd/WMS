declare module 'jsbarcode' {
  interface JsBarcodeOptions {
    format?: string;
    displayValue?: boolean;
    fontSize?: number;
    height?: number;
    margin?: number;
  }
  function JsBarcode(element: SVGElement | string, value: string, options?: JsBarcodeOptions): void;
  export default JsBarcode;
}
