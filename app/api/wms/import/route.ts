import {NextRequest,NextResponse} from 'next/server';
export const runtime='nodejs';
export const dynamic='force-dynamic';
type Row=Record<string,unknown>;
async function session(req:NextRequest){
 const url=process.env.NEXT_PUBLIC_SUPABASE_URL,key=process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY,token=req.cookies.get('wms_access_token')?.value;
 if(!url||!key||!token)throw new Error('Sesión no válida');
 const headers={apikey:key,Authorization:`Bearer ${token}`,'Content-Type':'application/json'};
 const auth=await fetch(new URL('/auth/v1/user',url),{headers,cache:'no-store'});
 if(!auth.ok)throw new Error('Sesión no válida');
 const user=await auth.json() as {id?:string}; if(!user.id)throw new Error('Sesión no válida');
 const p=await fetch(new URL('/rest/v1/wms_profiles?select=id,username,role,active&id=eq.'+encodeURIComponent(user.id),url),{headers,cache:'no-store'});
 const rows=await p.json();const profile=rows[0];
 if(!profile?.active)throw new Error('Cuenta WMS inactiva');
 if(profile.username!=='NBETANCUR'||profile.role!=='admin_principal')throw new Error('La importación masiva está reservada al administrador principal.');
 return {url,headers,userId:user.id};
}
async function rpc(url:string,headers:Record<string,string>,name:string,args:Row){
 const r=await fetch(new URL('/rest/v1/rpc/'+name,url),{method:'POST',headers,body:JSON.stringify(args),cache:'no-store'});
 const body=await r.json().catch(()=>null);if(!r.ok)throw new Error(body?.message||body?.hint||'Falló '+name);return body;
}
const clean=(v:unknown)=>String(v??'').trim();
const logisticScheme=(code:string)=>/^INT-[A-Z0-9-]{4,60}$/.test(code)?'INTERNAL':'LEGACY';
const validLogisticCode=(code:string)=>/^INT-[A-Z0-9-]{4,60}$/.test(code)||/^\\d{1,32}$/.test(code);
export async function GET(req:NextRequest){
 try{const c=await session(req);
  const w=await fetch(new URL('/rest/v1/wms_warehouses?select=id,code,name,active&active=eq.true&order=code.asc',c.url),{headers:c.headers,cache:'no-store'});
  if(!w.ok)throw new Error('No se pudieron cargar los almacenes');
  const warehouses=await w.json() as Row[];
  // PostgREST limits responses to 1,000 rows by default. Load locations per
  // warehouse so a combined multi-warehouse list can never be silently truncated.
  const locationResults=await Promise.all(warehouses.map(async warehouse=>{
   const response=await fetch(new URL('/rest/v1/wms_locations?select=id,code,warehouse_id,active&warehouse_id=eq.'+encodeURIComponent(String(warehouse.id))+'&active=eq.true&order=code.asc',c.url),{headers:{...c.headers,Prefer:'count=exact',Range:'0-999'},cache:'no-store'});
   if(!response.ok)throw new Error('No se pudieron cargar las ubicaciones del almacén '+clean(warehouse.name));
   return await response.json() as Row[];
  }));
  const locations=locationResults.flat();
  return NextResponse.json({warehouses,locations});
 }catch(e){return NextResponse.json({error:e instanceof Error?e.message:'Error interno'},{status:401})}
}
export async function POST(req:NextRequest){
 try{
  const c=await session(req);const body=await req.json() as {rows?:Row[]};
  const rows=body.rows;if(!Array.isArray(rows)||rows.length===0||rows.length>5000)return NextResponse.json({error:'El archivo debe contener entre 1 y 5.000 filas.'},{status:400});
  const errors:string[]=[];
  const fileSsccs=new Set<string>();
  for(let i=0;i<rows.length;i++){const x=rows[i],n=i+1;
   if(!clean(x.sku)||!clean(x.description)||!clean(x.warehouse))errors.push(`Fila ${n}: Código SKU, Descripción Insumo y Bodega son obligatorios.`);
   if(Number(x.quantity)<0)errors.push(`Fila ${n}: Stock Físico no puede ser negativo.`);
   if(Number(x.quantity)>0&&(!clean(x.lot)||!clean(x.location)))errors.push(`Fila ${n}: Lote y Ubicación son obligatorios cuando hay stock físico.`);
   const blocked=Number(x.committed||0)+Number(x.reserve_stock||0);if(Number(x.committed||0)<0||Number(x.reserve_stock||0)<0||blocked>Number(x.quantity||0))errors.push(`Fila ${n}: Comprometido + Stock Reserva no pueden superar Stock Físico.`);
   if(Number(x.net_kg||0)<0||Number(x.gross_kg||0)<0)errors.push(`Fila ${n}: los pesos no pueden ser negativos.`);
   if(x.sscc){const code=clean(x.sscc).toUpperCase();if(!validLogisticCode(code))errors.push(`Fila ${n}: el identificador debe ser INT- o un LPN histórico numérico; no se transforma en GS1.`);if(fileSsccs.has(code))errors.push(`Fila ${n}: el identificador ${code} está repetido. Cada pallet requiere un identificador único.`);fileSsccs.add(code);}
   if(x.parent_sscc&& !validLogisticCode(clean(x.parent_sscc).toUpperCase()))errors.push(`Fila ${n}: SSCC Padre debe ser INT- o un LPN histórico numérico.`);
   if(x.available!==undefined&&x.available!==''&&Number(x.available)!==Number(x.quantity||0)-Number(x.committed||0)-Number(x.reserve_stock||0))errors.push(`Fila ${n}: Disponible debe ser igual a Stock Físico menos Comprometido y Stock Reserva.`);
  }
  if(errors.length)return NextResponse.json({error:'Hay filas que requieren corrección.',details:errors.slice(0,100),totalErrors:errors.length},{status:400});
  const warehouseNames=new Set(rows.map(x=>clean(x.warehouse).toUpperCase()));
  if(warehouseNames.size!==1)return NextResponse.json({error:'Para proteger la carga, importa un solo almacén por archivo. Separa INSUMOS y and insumos en archivos distintos.'},{status:400});
  const warehouseRows=await (await fetch(new URL('/rest/v1/wms_warehouses?select=id,code,name&active=eq.true',c.url),{headers:c.headers,cache:'no-store'})).json() as Row[];
  const warehouse=warehouseRows.find(w=>[clean(w.code),clean(w.name)].some(v=>v.toUpperCase()===clean(rows[0].warehouse).toUpperCase()|| (v.toUpperCase()==='AND_INSUMOS'&&clean(rows[0].warehouse).toUpperCase()==='AND INSUMOS')));
  if(!warehouse)return NextResponse.json({error:'El almacén indicado no existe o está inactivo.'},{status:400});
  const locRes=await fetch(new URL('/rest/v1/wms_locations?select=id,code,warehouse_id&warehouse_id=eq.'+encodeURIComponent(String(warehouse.id))+'&active=eq.true',c.url),{headers:c.headers,cache:'no-store'});
  const locations=await locRes.json() as Row[];
  // Preflight: validate every physical location and SSCC before creating catalog or logistic records.
  for(let i=0;i<rows.length;i++){
   const x=rows[i];if(Number(x.quantity)<=0||clean(x.location)==='0-0-0')continue;
   if(!locations.some(l=>clean(l.code).toUpperCase()===clean(x.location).toUpperCase())){
    errors.push(`Fila ${i+1}: ubicación ${clean(x.location)} no existe en ${clean(warehouse.name)}. Créala primero en Maestros y ubicaciones.`);
   }
  }
  if(errors.length)return NextResponse.json({error:'No se inició la importación. Corrige las filas indicadas.',details:errors.slice(0,100),totalErrors:errors.length},{status:400});
  const service=process.env.SUPABASE_SERVICE_ROLE_KEY;if(!service)throw new Error('Falta configurar la clave administrativa del WMS.');
  const adminHeaders={apikey:service,Authorization:`Bearer ${service}`,'Content-Type':'application/json'};
  const lookupCodes=[...new Set(rows.flatMap(x=>[clean(x.sscc).toUpperCase(),clean(x.parent_sscc).toUpperCase()]).filter(Boolean))];
  const existingUnits:Row[]=lookupCodes.length?await (async()=>{
   const params=new URLSearchParams({select:'id,sscc,sscc_scheme',sscc:`in.(${lookupCodes.join(',')})`});
   const response=await fetch(new URL('/rest/v1/wms_logistic_units?'+params.toString(),c.url),{headers:adminHeaders,cache:'no-store'});
   if(!response.ok)throw new Error('No se pudo validar la unicidad de los SSCC existentes.');
   return await response.json() as Row[];
  })():[];
  const existingByCode=new Map(existingUnits.map(unit=>[clean(unit.sscc).toUpperCase(),unit]));
  const duplicateExisting=rows.find(x=>clean(x.sscc)&&existingByCode.has(clean(x.sscc).toUpperCase()));
  if(duplicateExisting)return NextResponse.json({error:'No se inició la importación: uno o más SSCC ya existen en el WMS. Cada pallet requiere un identificador nuevo.',details:['SSCC existente: '+clean(duplicateExisting.sscc)],totalErrors:1},{status:409});
  const parentCodes=new Set(rows.map(x=>clean(x.parent_sscc).toUpperCase()).filter(Boolean));
  const childCodes=new Set(rows.map(x=>clean(x.sscc).toUpperCase()).filter(Boolean));
  const parentChildCollision=[...parentCodes].find(code=>childCodes.has(code));
  if(parentChildCollision)return NextResponse.json({error:'No se inició la importación: un mismo SSCC no puede ser pallet y SSCC padre.',details:['Código conflictivo: '+parentChildCollision],totalErrors:1},{status:400});
  const invalidParent=existingUnits.find(unit=>{const code=clean(unit.sscc).toUpperCase();return parentCodes.has(code)&&clean(unit.sscc_scheme).toUpperCase()!==logisticScheme(code);});
  if(invalidParent)return NextResponse.json({error:'No se inició la importación: el SSCC padre existente no es un identificador interno.',details:['SSCC padre: '+clean(invalidParent.sscc)],totalErrors:1},{status:400});
  const productRes=await fetch(new URL('/rest/v1/wms_products?select=id,sku,description,barcode,net_kg_per_unit,gross_kg_per_unit,units_per_package,package_code,info1,info2',c.url),{headers:c.headers,cache:'no-store'});
  if(!productRes.ok)throw new Error('No se pudo consultar el catálogo de artículos');
  const products=await productRes.json() as Row[];const productMap=new Map(products.map(p=>[clean(p.sku),p]));
  // Barcode values are opaque text: preserve exact payloads and reject collisions before any write.
  const barcodeBySku=new Map<string,string>();const barcodeOwners=new Map<string,string>();
  for(let i=0;i<rows.length;i++){
   const sku=clean(rows[i].sku);const rawBarcode=rows[i].barcode;const barcode=typeof rawBarcode==='string'?rawBarcode:'';
   if(!barcode)continue;
   const priorForSku=barcodeBySku.get(sku);
   if(priorForSku!==undefined&&priorForSku!==barcode)errors.push(`Fila ${i+1}: el SKU ${sku} tiene más de un código de barras en el mismo archivo.`);
   barcodeBySku.set(sku,barcode);
   const priorSku=barcodeOwners.get(barcode);
   if(priorSku!==undefined&&priorSku!==sku)errors.push(`Fila ${i+1}: el código de barras ${barcode} está asignado a más de un SKU.`);
   barcodeOwners.set(barcode,sku);
   const existingOwner=products.find(p=>p.barcode===barcode&&clean(p.sku)!==sku);
   if(existingOwner)errors.push(`Fila ${i+1}: el código de barras ${barcode} ya pertenece al SKU ${clean(existingOwner.sku)}.`);
   const current=productMap.get(sku);
   if(current?.barcode&&current.barcode!==barcode)errors.push(`Fila ${i+1}: el SKU ${sku} ya tiene otro código de barras registrado; no se sobrescribió.`);
  }
  if(errors.length)return NextResponse.json({error:'No se inició la importación. Corrige los códigos de barras duplicados o conflictivos.',details:errors.slice(0,100),totalErrors:errors.length},{status:409});
  const prepared:Row[]=[];
  for(let i=0;i<rows.length;i++){const x=rows[i];let location:Row|null=null;if(Number(x.quantity)>0){location=locations.find(l=>clean(l.code).toUpperCase()===clean(x.location).toUpperCase())||null;
   if(clean(x.location)==='0-0-0'&&!location){const created=await rpc(c.url,c.headers,'wms_create_location',{w:warehouse.id,c:'0-0-0'});location={id:created,code:'0-0-0',warehouse_id:warehouse.id};locations.push(location);}
   if(!location){errors.push(`Fila ${i+1}: ubicación ${clean(x.location)} no existe en ${clean(warehouse.name)}. Créala primero en Maestros y ubicaciones.`);continue;}}
   let product=productMap.get(clean(x.sku));
   if(!product){const id=await rpc(c.url,c.headers,'wms_create_product',{s:clean(x.sku),d:clean(x.description),n:x.net_kg_per_unit??null,g:x.gross_kg_per_unit??null,u:x.units_per_package??null,c:x.package_code??null});product={id,sku:clean(x.sku),description:clean(x.description),info1:null,info2:null};productMap.set(clean(x.sku),product);}
   prepared.push({...x,product_id:product.id,location_id:location?.id??null,catalog_only:Number(x.quantity)===0});
  }
  if(errors.length)return NextResponse.json({error:'No se inició la importación. Corrige las filas indicadas.',details:errors.slice(0,100),totalErrors:errors.length},{status:400});
  // Keep the source template's product-level attributes even for zero-stock catalog rows.
  const productMetadataDone=new Set<string>();
  for(const x of prepared){const pid=String(x.product_id);if(productMetadataDone.has(pid))continue;productMetadataDone.add(pid);const current=productMap.get(clean(x.sku))||{};const p1=JSON.stringify({legacy_info1:current.info1??'',source_info1:x.info1??'',family:x.family??'',unit:x.unit??'',zone:x.zone??'',state:x.state??'',supplier:x.supplier??'',supervisor:x.supervisor??'',authorized_destination:x.authorized_destination??'',source:'ranchillo_excel'});const p2=JSON.stringify({legacy_info2:current.info2??'',source_info2:x.info2??''});const patch=await fetch(new URL('/rest/v1/wms_products?id=eq.'+encodeURIComponent(pid),c.url),{method:'PATCH',headers:{...adminHeaders,Prefer:'return=minimal'},body:JSON.stringify({info1:p1,info2:p2,...(barcodeBySku.has(clean(x.sku))?{barcode:barcodeBySku.get(clean(x.sku))}:{})}),cache:'no-store'});if(!patch.ok)throw new Error('No se pudieron conservar los datos maestros del SKU '+clean(x.sku));}
  
  // New pallet SSCCs make each receipt a distinct traceable logistic unit.
  const parentMap=new Map<string,string>();const unitMap=new Map<string,string>();const lines:Row[]=[];const postImport:Row[]=[];
  for(let i=0;i<prepared.length;i++){const x=prepared[i];if(Number(x.quantity)<=0)continue;let parentId:string|null=null;
   if(clean(x.parent_sscc)){const parentCode=clean(x.parent_sscc).toUpperCase();if(!parentMap.has(parentCode)){const existing=existingByCode.get(parentCode);if(existing)parentMap.set(parentCode,String(existing.id));else{const id=await rpc(c.url,c.headers,'wms_create_logistic_unit',{code:parentCode,scheme:logisticScheme(parentCode)});parentMap.set(parentCode,String(id));}}parentId=parentMap.get(parentCode)!;}
   const explicit=clean(x.sscc).toUpperCase();const unitKey=explicit||'AUTO:'+String(i);let lu=unitMap.get(unitKey);if(!lu){const code=explicit||'INT-RAN-IMP-'+Date.now().toString(36).toUpperCase()+'-'+String(i+1).padStart(5,'0');lu=String(await rpc(c.url,c.headers,'wms_create_logistic_unit',{code,scheme:logisticScheme(code)}));unitMap.set(unitKey,lu);}
   if(parentId){const patch=await fetch(new URL('/rest/v1/wms_logistic_units?id=eq.'+encodeURIComponent(String(lu)),c.url),{method:'PATCH',headers:{...adminHeaders,Prefer:'return=minimal'},body:JSON.stringify({sscc_parent_id:parentId}),cache:'no-store'});if(!patch.ok)throw new Error('No se pudo vincular el SSCC padre en la fila '+(i+1));}
   lines.push({product_id:x.product_id,location_id:x.location_id,logistic_unit_id:lu,lot:clean(x.lot),quantity:Number(x.quantity),net_kg:Number(x.net_kg||0),gross_kg:Number(x.gross_kg||0),manufactured_on:x.manufactured_on||null,expires_on:x.expires_on||null,package_count:Number(x.package_count||0),package_code:clean(x.package_code)||null});
   postImport.push({product_id:x.product_id,location_id:x.location_id,logistic_unit_id:lu,lot:clean(x.lot),reserved_units:Number(x.reserved||0),received_on:x.received_on||null,info1:JSON.stringify({source_info1:x.info1??'',family:x.family??'',unit:x.unit??'',zone:x.zone??'',state:x.state??'',supplier:x.supplier??'',supervisor:x.supervisor??'',authorized_destination:x.authorized_destination??'',committed:Number(x.committed||0),reserve_stock:Number(x.reserve_stock||0)}),info2:JSON.stringify({source_info2:x.info2??'',source:'ranchillo_excel'}),package_count:Number(x.package_count||0),package_code:clean(x.package_code)||null});
  }
  const receipt='IMP-'+new Date().toISOString().replace(/[-:.TZ]/g,'').slice(0,14)+'-'+Math.random().toString(36).slice(2,6).toUpperCase();
  const receiptId=lines.length?await rpc(c.url,c.headers,'wms_receive_goods',{r:receipt,w:warehouse.id,lines,ref:'Importación masiva Excel'}):null;
  for(const meta of postImport){const q=new URLSearchParams({product_id:'eq.'+meta.product_id,warehouse_id:'eq.'+warehouse.id,location_id:'eq.'+meta.location_id,logistic_unit_id:'eq.'+meta.logistic_unit_id,lot:'eq.'+meta.lot});
   const patch=await fetch(new URL('/rest/v1/wms_inventory?'+q.toString(),c.url),{method:'PATCH',headers:{...adminHeaders,Prefer:'return=minimal'},body:JSON.stringify({reserved_units:meta.reserved_units,...(meta.received_on?{received_on:meta.received_on}:{}),info1:meta.info1,info2:meta.info2,package_count:meta.package_count,package_code:meta.package_code}),cache:'no-store'});
   if(!patch.ok)throw new Error('El stock se recibió, pero falló la actualización de datos complementarios. Revisa el inventario antes de repetir la importación.');
  }
  return NextResponse.json({ok:true,receipt_no:lines.length?receipt:null,receipt_id:receiptId,warehouse:warehouse.name,imported:lines.length,catalog_only:prepared.filter(x=>x.catalog_only).length,blocked_units:prepared.reduce((sum,x)=>sum+Number(x.committed||0)+Number(x.reserve_stock||0),0)},{status:201});
 }catch(e){return NextResponse.json({error:e instanceof Error?e.message:'Error interno al importar'},{status:400})}
}
