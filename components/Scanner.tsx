'use client';

import {useCallback,useEffect,useMemo,useRef,useState} from 'react';
import {ScanBarcode,Search,RefreshCw,Package,AlertTriangle,CheckCircle2,Camera,CameraOff,Flashlight,History,Focus,MapPin,Boxes,LoaderCircle} from 'lucide-react';
import {BrowserMultiFormatReader} from '@zxing/browser';
import {BarcodeFormat,DecodeHintType} from '@zxing/library';
import {resolveBarcode} from '../lib/wms/barcode-resolver.mjs';

type Row=Record<string,unknown>;
type ScanKind='location'|'pallet'|'lot'|'product'|'ambiguous'|'not-found'|'';
type CameraControl={stop:()=>void};

const s=(v:unknown)=>String(v??'');
const one=(v:unknown):Row=>Array.isArray(v)?(v[0] as Row||{}):(v as Row||{});
export default function Scanner({onScan}:{onScan?:(code:string)=>void}={}){
 const [inventory,setInventory]=useState<Row[]>([]);
 const [locations,setLocations]=useState<Row[]>([]);
 const [products,setProducts]=useState<Row[]>([]);
 const [code,setCode]=useState('');
 const [message,setMessage]=useState('');
 const [kind,setKind]=useState<ScanKind>('');
 const [busy,setBusy]=useState(true);
 const [cameraOn,setCameraOn]=useState(false);
 const [cameraBusy,setCameraBusy]=useState(false);
 const [cameraError,setCameraError]=useState('');
 const [cameras,setCameras]=useState<MediaDeviceInfo[]>([]);
 const [cameraId,setCameraId]=useState('');
 const [torchOn,setTorchOn]=useState(false);
 const [history,setHistory]=useState<{code:string;time:string;kind:ScanKind}[]>([]);
 const [historyOpen,setHistoryOpen]=useState(false);
 const input=useRef<HTMLInputElement>(null);
 const video=useRef<HTMLVideoElement>(null);
 const cameraControl=useRef<CameraControl|null>(null);
 const lastRead=useRef<{value:string;at:number}>({value:'',at:0});
 const streamTrack=useRef<MediaStreamTrack|null>(null);
 const autoStartAttempted=useRef(false);

 const load=useCallback(async()=>{
  setBusy(true);
  try{
   const [a,b,c]=await Promise.all(['/api/wms/inventory','/api/wms/locations','/api/wms/products'].map(async url=>{
    const r=await fetch(url,{cache:'no-store'});const d=await r.json();
    if(!r.ok)throw Error(d.error||'No se pudo cargar la información del WMS.');
    return d;
   }));
   const nextInventory:Row[]=Array.isArray(a)?a:[];
   const nextLocations:Row[]=Array.isArray(b)?b:[];
   const nextProducts:Row[]=Array.isArray(c)?c:[];
   setInventory(nextInventory);
   setLocations(nextLocations);
   setProducts(nextProducts);
   return {inventory:nextInventory,locations:nextLocations,products:nextProducts};
  }catch(e){
   const reason=e instanceof Error?e.message:'Error de conexión';
   setCameraError(reason);
   throw e;
  }finally{setBusy(false);}
 },[]);

 useEffect(()=>{void load().catch(()=>undefined);},[load]);

 const stopCamera=useCallback(()=>{
  cameraControl.current?.stop();
  cameraControl.current=null;
  if(video.current?.srcObject){
   for(const track of (video.current.srcObject as MediaStream).getTracks())track.stop();
   video.current.srcObject=null;
  }
  streamTrack.current=null;
  setCameraOn(false);
  setCameraBusy(false);
  setTorchOn(false);
 },[]);

 useEffect(()=>()=>{cameraControl.current?.stop();if(video.current?.srcObject)for(const track of (video.current.srcObject as MediaStream).getTracks())track.stop();},[]);

 const search=useCallback((value:string,data:{locations:Row[];inventory:Row[];products:Row[]})=>{
  if(value.length===0)return;
  setMessage(value);
  setCameraError('');
  const result=resolveBarcode(value,data);
  const found=result.kind as ScanKind;
  setKind(found);
  setHistory(prev=>[{code:value,time:new Date().toLocaleTimeString(),kind:found},...prev.filter(item=>item.code!==value)].slice(0,12));
  return found;
 },[]);

 const playFeedback=useCallback(()=>{
  try{
   const AudioContextConstructor=window.AudioContext;
   if(!AudioContextConstructor)return;
   const context=new AudioContextConstructor();
   if(context.state==='suspended')void context.resume();
   const oscillator=context.createOscillator();
   const gain=context.createGain();
   oscillator.type='sine';
   oscillator.frequency.setValueAtTime(880,context.currentTime);
   gain.gain.setValueAtTime(0.0001,context.currentTime);
   gain.gain.exponentialRampToValueAtTime(0.12,context.currentTime+0.012);
   gain.gain.exponentialRampToValueAtTime(0.0001,context.currentTime+0.13);
   oscillator.connect(gain);gain.connect(context.destination);
   oscillator.start();oscillator.stop(context.currentTime+0.14);
   oscillator.onended=()=>{void context.close();};
  }catch{/* Audio feedback is best-effort; visual confirmation remains available. */}
 },[]);

 const acceptRead=useCallback(async(value:string)=>{
  // Remove only keyboard transport terminators, never alter the barcode payload.
  const normalized=value.replace(/[\r\n]+$/,'');
  if(normalized.length===0)return;
  const now=Date.now();
  if(lastRead.current.value===normalized&&now-lastRead.current.at<1400)return;
  lastRead.current={value:normalized,at:now};
  playFeedback();
  if(typeof navigator!=='undefined'&&'vibrate' in navigator)navigator.vibrate?.(70);
  try{
   const data=await load();
   if(!data)throw new Error('No se pudieron actualizar los datos del inventario.');
   search(normalized,data);
   onScan?.(normalized);
  }catch(e){
   setKind('');
   setMessage('');
   setCameraError(e instanceof Error?e.message:'No se pudo consultar el inventario.');
  }
 },[load,onScan,playFeedback,search]);

 const startCamera=useCallback(async(requestedCameraId?:string)=>{
  if(cameraBusy||cameraControl.current)return;
  setCameraBusy(true);setCameraError('');
  try{
   if(!window.isSecureContext)throw new Error('La cámara requiere una conexión HTTPS segura. Abre WMS desde su dominio HTTPS.');
   if(!navigator.mediaDevices?.getUserMedia)throw new Error('Este navegador no permite acceder a la cámara. Usa HTTPS o un lector USB/Bluetooth.');
   const permissionStream=await navigator.mediaDevices.getUserMedia({video:{facingMode:{ideal:'environment'}},audio:false});
   permissionStream.getTracks().forEach(track=>track.stop());
   const devices=await navigator.mediaDevices.enumerateDevices();
   const available=devices.filter(device=>device.kind==='videoinput');
   setCameras(available);
   const preferred=requestedCameraId||cameraId||available.find(device=>/back|rear|environment|trasera|posterior/i.test(device.label))?.deviceId;
   if(!available.length)throw new Error('No se detectó ninguna cámara disponible.');
   if(!video.current)throw new Error('No se pudo preparar la vista de cámara.');
   const hints=new Map<DecodeHintType,unknown>();
   hints.set(DecodeHintType.POSSIBLE_FORMATS,[BarcodeFormat.QR_CODE,BarcodeFormat.CODE_128,BarcodeFormat.CODE_39,BarcodeFormat.CODE_93,BarcodeFormat.CODABAR,BarcodeFormat.EAN_8,BarcodeFormat.EAN_13,BarcodeFormat.UPC_A,BarcodeFormat.UPC_E,BarcodeFormat.ITF,BarcodeFormat.DATA_MATRIX,BarcodeFormat.PDF_417,BarcodeFormat.AZTEC]);
   hints.set(DecodeHintType.TRY_HARDER,true);
   const reader=new BrowserMultiFormatReader(hints);
   const controls=await reader.decodeFromVideoDevice(preferred,video.current,(result)=>{
    if(result)acceptRead(result.getText());
   });
   cameraControl.current=controls;
   const stream=video.current.srcObject as MediaStream|null;
   streamTrack.current=stream?.getVideoTracks()[0]||null;
   if(!streamTrack.current||streamTrack.current.readyState!=='live')throw new Error('La cámara no entregó una transmisión de video activa.');
   await video.current.play();
   if(video.current.readyState<2)await new Promise<void>((resolve,reject)=>{const timer=window.setTimeout(()=>reject(new Error('La vista previa de la cámara no respondió.')),5000);video.current?.addEventListener('loadeddata',()=>{window.clearTimeout(timer);resolve();},{once:true});});
   setCameraId(preferred||'');
   setCameraOn(true);
  }catch(e){
   stopCamera();
   const name=e instanceof Error?e.name:'';
   setCameraError(name==='NotAllowedError'?'Permiso de cámara denegado. Autoriza la cámara en los ajustes del navegador.':name==='NotFoundError'?'No se encontró una cámara disponible.':e instanceof Error?e.message:'No se pudo iniciar la cámara.');
  }finally{setCameraBusy(false);}
 },[acceptRead,cameraBusy,cameraId,stopCamera]);

 useEffect(()=>{
  if(autoStartAttempted.current)return;
  autoStartAttempted.current=true;
  void startCamera();
 },[startCamera]);

 const changeCamera=async(id:string)=>{
  stopCamera();setCameraId(id);
  window.setTimeout(()=>{void startCamera(id);},120);
 };

 const toggleTorch=async()=>{
  const track=streamTrack.current;
  if(!track)return;
  try{
   await track.applyConstraints({advanced:[{torch:!torchOn} as unknown as MediaTrackConstraintSet]});
   setTorchOn(value=>!value);
  }catch{setCameraError('La cámara seleccionada no admite control de linterna.');}
 };

 const location=useMemo(()=>locations.find(l=>(typeof l.barcode_value==='string'&&l.barcode_value===message)||(typeof l.code==='string'&&l.code===message)),[locations,message]);
 const pallet=useMemo(()=>inventory.filter(row=>typeof one(row.wms_logistic_units).sscc==='string'&&one(row.wms_logistic_units).sscc===message),[inventory,message]);
 const product=useMemo(()=>products.find(p=>(typeof p.barcode==='string'&&p.barcode===message)||(typeof p.sku==='string'&&p.sku===message)),[products,message]);
 const locationStock=useMemo(()=>location?inventory.filter(row=>s(row.location_id)===s(location.id)):[],[inventory,location]);
 const productStock=useMemo(()=>inventory.filter(row=>typeof one(row.wms_products).sku==='string'&&(one(row.wms_products).sku===message||one(row.wms_products).sku===product?.sku)),[inventory,message,product]);
 const lotStock=useMemo(()=>inventory.filter(row=>typeof row.lot==='string'&&row.lot===message),[inventory,message]);

 return <section className="scanner-module">
  <div className="scanner-intro">
   <div className="scanner-icon"><ScanBarcode size={23}/></div>
   <div><span className="eyebrow">CAPTURA MULTIDISPOSITIVO</span><h2>Pistoleo profesional de artículos y ubicaciones</h2><p>Usa la cámara del celular o un lector USB/Bluetooth. Cada lectura consulta datos reales del inventario, pallet, artículo o ubicación.</p></div>
   <button className="secondary-button" onClick={()=>void load().catch(()=>undefined)} disabled={busy}><RefreshCw size={14}/> Actualizar datos</button>
  </div>

  <div className="scanner-camera-panel">
   <div className="scanner-camera-heading"><div><span className="eyebrow">LECTURA ÓPTICA</span><h3>Escáner con cámara</h3><p>Compatible con códigos EAN-8/13, UPC, Code 128, Code 39, ITF y QR.</p></div><span className={cameraOn?'camera-status active':'camera-status'}><i/>{cameraOn?'CÁMARA ACTIVA':'CÁMARA DETENIDA'}</span></div>
   {cameraOn||cameraBusy?<div className="scanner-video-wrap"><video ref={video} className="scanner-video" muted playsInline autoPlay/><div className="scanner-viewfinder"><span/><span/><span/><span/><i/></div>{cameraBusy&&<div className="scanner-camera-loading"><LoaderCircle size={22}/> Iniciando cámara…</div>}</div>:<div className="scanner-camera-placeholder"><Camera size={30}/><b>{cameraBusy?'Preparando cámara…':'Cámara lista para iniciar'}</b><span>Al abrir este módulo se solicita acceso automáticamente. Si el permiso fue rechazado, puedes volver a intentarlo.</span></div>}
   {cameraError&&<div className="scanner-camera-error" role="alert"><AlertTriangle size={16}/>{cameraError}</div>}
   <div className="scanner-camera-actions">
    {!cameraOn?<button className="primary-button" onClick={()=>void startCamera()} disabled={cameraBusy||busy}><Camera size={16}/>{cameraBusy?'Iniciando…':'Activar cámara'}</button>:<button className="secondary-button" onClick={stopCamera}><CameraOff size={16}/> Detener cámara</button>}
    {cameraOn&&<button className="secondary-button" onClick={()=>void toggleTorch()}><Flashlight size={16}/>{torchOn?'Apagar linterna':'Linterna'}</button>}
    {cameras.length>1&&<select aria-label="Seleccionar cámara" value={cameraId} onChange={e=>void changeCamera(e.target.value)}>{cameras.map((camera,index)=><option key={camera.deviceId} value={camera.deviceId}>{camera.label||'Cámara '+(index+1)}</option>)}</select>}
   </div>
  </div>

  <div className="scanner-input-panel">
   <div className="scanner-field-heading"><label htmlFor="wms-scan-input">Código escaneado / entrada manual</label><button className="scanner-focus-button" onClick={()=>input.current?.focus()}><Focus size={14}/> Enfocar lector</button></div>
   <div className="scanner-input-row"><input id="wms-scan-input" ref={input} value={code} onChange={e=>setCode(e.target.value)} onKeyDown={e=>{if(e.key==='Enter'||e.key==='Tab'){const raw=input.current?.value??code;if(raw.length>0){e.preventDefault();void acceptRead(raw);setCode('');}}}} placeholder="Escanea SKU, EAN/UPC, SSCC o LOC-…" autoComplete="off" autoCapitalize="off" spellCheck={false}/><button className="primary-button" onClick={()=>{const raw=input.current?.value??code;void acceptRead(raw);setCode('');}} disabled={busy||code.length===0}><Search size={15}/> Consultar</button></div>
   <small>La pistola USB/Bluetooth puede terminar con Enter o Tab. Se captura el valor directamente del campo antes de limpiar la entrada, sin perder el último carácter ni quitar ceros iniciales. La cámara consulta automáticamente.</small>
  </div>

  <div className="scanner-quick-stats"><div><MapPin size={16}/><b>{locations.length}</b><span>Ubicaciones</span></div><div><Package size={16}/><b>{products.length}</b><span>Artículos</span></div><div><Boxes size={16}/><b>{inventory.length}</b><span>Registros de stock</span></div></div>

  {busy?<div className="empty-state">Cargando datos de trazabilidad…</div>:kind==='location'&&location?<div className="scan-result"><div className="scan-result-title"><CheckCircle2 size={19}/><div><b>Ubicación identificada</b><span>{s(location.code)} · {s(one(location.wms_warehouses).name||one(location.wms_warehouses).code)} · {s(location.barcode_value)}</span></div></div><div className="scan-stock-list">{locationStock.length?locationStock.map(row=>{const p=one(row.wms_products),u=one(row.wms_logistic_units);return <article className="scan-stock-row" key={s(row.id)}><Package size={18}/><div><b>{s(p.sku)} · {s(p.description)}</b><span>Lote {s(row.lot)} · SSCC {s(u.sscc)} · Reserva {s(row.reserved_units)} · Disponible {s(Number(row.total_units||0)-Number(row.reserved_units||0))} · Neto {s(row.net_kg)} kg · Bruto {s(row.gross_kg)} kg</span></div><strong>{s(row.total_units)} unid.</strong></article>}):<p className="scan-empty">La posición está libre de stock.</p>}</div></div>
  :kind==='pallet'&&pallet.length>0?<div className="scan-result"><div className="scan-result-title"><CheckCircle2 size={19}/><div><b>Pallet / SSCC identificado</b><span>{message}</span></div></div><div className="scan-stock-list">{pallet.map(row=>{const p=one(row.wms_products),l=one(row.wms_locations),w=one(row.wms_warehouses);return <article className="scan-stock-row" key={s(row.id)}><Package size={18}/><div><b>{s(p.sku)} · {s(p.description)}</b><span>Lote {s(row.lot)} · {s(w.name||w.code)} / {s(l.code)} · Reserva {s(row.reserved_units)} · Disponible {s(Number(row.total_units||0)-Number(row.reserved_units||0))} · Neto {s(row.net_kg)} kg · Bruto {s(row.gross_kg)} kg</span></div><strong>{s(row.total_units)} unid.</strong></article>})}</div></div>
  :kind==='lot'&&lotStock.length>0?<div className="scan-result"><div className="scan-result-title"><CheckCircle2 size={19}/><div><b>Lote identificado</b><span>{message} · {lotStock.length} registro(s) de inventario</span></div></div><div className="scan-stock-list">{lotStock.map(row=>{const p=one(row.wms_products),l=one(row.wms_locations),w=one(row.wms_warehouses),u=one(row.wms_logistic_units);return <article className="scan-stock-row" key={s(row.id)}><Package size={18}/><div><b>{s(p.sku)} · {s(p.description)}</b><span>SSCC {s(u.sscc)} · {s(w.name||w.code)} / {s(l.code)} · Reserva {s(row.reserved_units)} · Disponible {s(Number(row.total_units||0)-Number(row.reserved_units||0))} · Neto {s(row.net_kg)} kg · Bruto {s(row.gross_kg)} kg</span></div><strong>{s(row.total_units)} unid.</strong></article>})}</div></div>
  :kind==='product'&&product?<div className="scan-result"><div className="scan-result-title"><CheckCircle2 size={19}/><div><b>Artículo identificado</b><span>{s(product.sku)} · {s(product.description)} · EAN/UPC {s(product.barcode)||'No registrado'}</span></div></div><div className="scan-stock-list">{productStock.length?productStock.map(row=>{const l=one(row.wms_locations),w=one(row.wms_warehouses),u=one(row.wms_logistic_units);return <article className="scan-stock-row" key={s(row.id)}><Package size={18}/><div><b>Lote {s(row.lot)}</b><span>SSCC {s(u.sscc)} · {s(w.name||w.code)} / {s(l.code)} · Total {s(row.total_units)} · Reserva {s(row.reserved_units)} · Disponible {s(Number(row.total_units||0)-Number(row.reserved_units||0))} · Neto {s(row.net_kg)} kg · Bruto {s(row.gross_kg)} kg · Recepción {s(row.received_on)} · Vence {s(row.expires_on)}</span></div><strong>{s(row.total_units)} unid.</strong></article>}):<p className="scan-empty">Artículo registrado sin existencias actuales.</p>}</div></div>
  :kind==='product'?<div className="scan-result"><div className="scan-result-title"><CheckCircle2 size={19}/><div><b>Artículo con stock identificado</b><span>SKU {message}</span></div></div><div className="scan-stock-list">{productStock.map(row=>{const p=one(row.wms_products),l=one(row.wms_locations),w=one(row.wms_warehouses),u=one(row.wms_logistic_units);return <article className="scan-stock-row" key={s(row.id)}><Package size={18}/><div><b>{s(p.description)}</b><span>Lote {s(row.lot)} · SSCC {s(u.sscc)} · {s(w.name||w.code)} / {s(l.code)} · Total {s(row.total_units)} · Reserva {s(row.reserved_units)} · Disponible {s(Number(row.total_units||0)-Number(row.reserved_units||0))} · Neto {s(row.net_kg)} kg · Bruto {s(row.gross_kg)} kg</span></div><strong>{s(row.total_units)} unid.</strong></article>})}</div></div>
  :kind==='ambiguous'?<div className="scan-not-found"><AlertTriangle size={20}/><b>Código ambiguo: no se seleccionó ningún registro</b><span>{message}</span><p>El mismo valor coincide con más de un tipo o con varios artículos. Revisa las etiquetas y los datos maestros antes de continuar. No se ejecutó ninguna operación.</p></div>
  :kind==='not-found'?<div className="scan-not-found"><AlertTriangle size={20}/><b>Código no encontrado</b><span>{message}</span><p>Verifica que el código esté registrado como SKU, código de barras, SSCC o etiqueta de ubicación.</p></div>
  :<div className="scan-ready"><ScanBarcode size={30}/><b>Listo para pistolear</b><span>Activa la cámara o escanea una etiqueta. El módulo identifica artículos, lotes, pallets y ubicaciones sin modificar el stock.</span></div>}

  <div className="scanner-history-panel"><button className="scanner-history-toggle" onClick={()=>setHistoryOpen(value=>!value)}><span><History size={16}/> Historial de lecturas <b>{history.length}</b></span><span>{historyOpen?'Ocultar':'Ver historial'}</span></button>{historyOpen&&<div className="scanner-history-list">{history.length?history.map(item=><button key={item.code} onClick={()=>{setMessage(item.code);setKind(item.kind);}}><span><b>{item.code}</b><small>{item.time}</small></span><small>{item.kind==='location'?'Ubicación':item.kind==='pallet'?'Pallet':item.kind==='lot'?'Lote':item.kind==='product'?'Artículo':item.kind==='ambiguous'?'Ambiguo':'No encontrado'}</small></button>):<p>No hay lecturas en esta sesión.</p>}</div>}</div>
 </section>;
}
