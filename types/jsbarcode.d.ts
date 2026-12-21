declare module 'jsbarcode' {
  type JsBarcodeOptions = {
    format?: string;
    lineColor?: string;
    width?: number;
    height?: number;
    displayValue?: boolean;
    fontSize?: number;
    margin?: number;
    textMargin?: number;
  };
  function JsBarcode(element: SVGElement, value: string, options?: JsBarcodeOptions): SVGElement;
  export default JsBarcode;
}
