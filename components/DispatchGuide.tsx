'use client';
import {Printer,X} from 'lucide-react';
type GuideLine={line_no:number;sku:string;description:string;lot:string|null;quantity:number|string};
type Guide={id:string;guide_no:string;order_id:string;order_no:string;customer:string;warehouse_code?:string|null;warehouse_name?:string|null;destination:string;status:string;lines:GuideLine[];total_items:number;total_quantity:number|string;created_at:string};
export default function DispatchGuide({guide,onClose}:{guide:Guide|null;onClose:()=>void}){
 if(!guide)return null;
 const number=(value:number|string)=>Number(value).toLocaleString('es-CL',{maximumFractionDigits:3});
 const date=new Date(guide.created_at);
 return <div className="dispatch-guide-backdrop" role="presentation" onMouseDown={e=>{if(e.target===e.currentTarget)onClose();}}>
  <section className="dispatch-guide-modal" role="dialog" aria-modal="true" aria-label="Guía de despacho">
   <div className="dispatch-guide-actions"><span><b>{guide.guide_no}</b> · Pedido {guide.order_no}</span><div><button type="button" className="secondary-button" onClick={onClose}><X size={15}/> Cerrar</button><button type="button" className="primary-button" onClick={()=>window.print()}><Printer size={15}/> Imprimir guía</button></div></div>
   <article className="dispatch-guide-print">
    <header className="dispatch-guide-header"><div><strong>WMS RANCHILLO</strong><small>SISTEMA DE GESTIÓN DE ALMACENES</small></div><div className="dispatch-guide-title"><h1>GUÍA DE DESPACHO</h1><b>{guide.guide_no}</b></div></header>
    <div className="dispatch-guide-meta">
     <div><small>PEDIDO</small><b>{guide.order_no}</b></div><div><small>FECHA DE EMISIÓN</small><b>{date.toLocaleString('es-CL')}</b></div>
     <div><small>CLIENTE</small><b>{guide.customer}</b></div><div><small>ALMACÉN DE ORIGEN</small><b>{[guide.warehouse_code,guide.warehouse_name].filter(Boolean).join(' — ')||'—'}</b></div>
     <div><small>DESTINO</small><b>{guide.destination}</b></div><div><small>ESTADO DEL PEDIDO</small><b>{guide.status==='cancelled'?'CANCELADO':'PENDIENTE DE PREPARACIÓN'}</b></div>
    </div>
    <table className="dispatch-guide-table"><thead><tr><th>N.º</th><th>CÓDIGO ARTÍCULO</th><th>DESCRIPCIÓN</th><th>LOTE</th><th className="quantity">CANTIDAD A ENTREGAR</th></tr></thead>
     <tbody>{guide.lines.map((line,i)=><tr key={line.line_no||i}><td>{line.line_no||i+1}</td><td><b>{line.sku}</b></td><td>{line.description}</td><td>{line.lot||'—'}</td><td className="quantity"><b>{number(line.quantity)}</b></td></tr>)}</tbody>
     <tfoot><tr><td colSpan={4}>TOTAL · {guide.total_items} LÍNEAS DE ARTÍCULO</td><td className="quantity">{number(guide.total_quantity)}</td></tr></tfoot>
    </table>
    <div className="dispatch-guide-signatures"><div><span>Preparado por</span><i/></div><div><span>Revisado por</span><i/></div><div><span>Entregado por</span><i/></div><div><span>Recibido por</span><i/></div></div>
    <div className="dispatch-guide-reception"><div><b>Fecha y hora de recepción:</b><i/></div><div><b>Observaciones:</b><i/><i/></div></div>
    <footer className="dispatch-guide-footer"><span>WMS RANCHILLO · DOCUMENTO DE PREPARACIÓN Y ENTREGA</span><span>{guide.guide_no}</span></footer>
   </article>
  </section>
 </div>;
}
