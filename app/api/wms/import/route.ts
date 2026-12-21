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
export async function GET(req:NextRequest){
 try{const c=await session(req);
  const [w,l]=await Promise.all([
   fetch(new URL('/rest/v1/wms_warehouses?select=id,code,name,active&active=eq.true&order=code.asc',c.url),{headers:c.headers,cache:'no-store'}),
   fetch(new URL('/rest/v1/wms_locations?select=id,code,warehouse_id,active&active=eq.true&order=code.asc',c.url),{headers:c.headers,cache:'no-store'})
  ]);
  if(!w.ok||!l.ok)throw new Error('No se pudieron cargar almacenes y ubicaciones');
  return NextResponse.json({warehouses:await w.json(),locations:await l.json()});
 }catch(e){return NextResponse.json({error:e instanceof Error?e.message:'Error interno'},{status:401})}
}
export async function POST(req:NextRequest){
 try{
  const c=await session(req);const body=await req.json() as {rows?:Row[]};
  const rows=body.rows;if(!Array.isArray(rows)||rows.length===0||rows.length>5000)return NextResponse.json({error:'El archivo debe contener entre 1 y 5.000 filas.'},{status:400});
  const errors:string[]=[];
  for(let i=0;i<rows.length;i++){const x=rows[i],n=i+1;
   if(!clean(x.sku)||!clean(x.description)||!clean(x.lot)||!clean(x.warehouse)||!clean(x.location))errors.push(`Fila ${n}: SKU, artículo, lote, almacén y ubicación son obligatorios.`);
   if(!(Number(x.quantity)>0))errors.push(`Fila ${n}: Total Unids debe ser mayor que cero.`);
   if(Number(x.reserved||0)<0||Number(x.reserved||0)>Number(x.quantity||0))errors.push(`Fila ${n}: Reserva no puede superar Total Unids.`);
   if(Number(x.net_kg||0)<0||Number(x.gross_kg||0)<0)errors.push(`Fila ${n}: los pesos no pueden ser negativos.`);
   if(x.sscc&& !/^INT-[A-Z0-9-]{4,60}$/.test(clean(x.sscc).toUpperCase()))errors.push(`Fila ${n}: el SSCC debe ser interno y comenzar con INT-. No se admite codificación GS1.`);\n   if(x.parent_sscc&& !/^INT-[A-Z0-9-]{4,60}$/.test(clean(x.parent_sscc).toUpperCase()))errors.push(`Fila ${n}: SSCC Padre debe ser un código interno que comience con INT-.`);\n   if(x.available!==undefined&&x.available!==''&&Number(x.available)!==Number(x.quantity||0)-Number(x.reserved||0))errors.push(`Fila ${n}: Disponible debe ser igual a Total Unids menos Reserva.`);
  }
  if(errors.length)return NextResponse.json({error:'Hay filas que requieren corrección.',details:errors.slice(0,100),totalErrors:errors.length},{status:400});
  const warehouseNames=new Set(rows.map(x=>clean(x.warehouse).toUpperCase()));
  if(warehouseNames.size!==1)return NextResponse.json({error:'Para proteger la carga, importa un solo almacén por archivo. Separa INSUMOS y and insumos en archivos distintos.'},{status:400});
  const warehouseRows=await (await fetch(new URL('/rest/v1/wms_warehouses?select=id,code,name&active=eq.true',c.url),{headers:c.headers,cache:'no-store'})).json() as Row[];
  const warehouse=warehouseRows.find(w=>[clean(w.code),clean(w.name)].some(v=>v.toUpperCase()===clean(rows[0].warehouse).toUpperCase()|| (v.toUpperCase()==='AND_INSUMOS'&&clean(rows[0].warehouse).toUpperCase()==='AND INSUMOS')));
  if(!warehouse)return NextResponse.json({error:'El almacén indicado no existe o está inactivo.'},{status:400});
  const locRes=await fetch(new URL('/rest/v1/wms_locations?select=id,code,warehouse_id&warehouse_id=eq.'+encodeURIComponent(String(warehouse.id))+'&active=eq.true',c.url),{headers:c.headers,cache:'no-store'});
  const locations=await locRes.json() as Row[];
  const productRes=await fetch(new URL('/rest/v1/wms_products?select=id,sku,description,net_kg_per_unit,gross_kg_per_unit,units_per_package,package_code',c.url),{headers:c.headers,cache:'no-store'});
  if(!productRes.ok)throw new Error('No se pudo consultar el catálogo de artículos');
  const products=await productRes.json() as Row[];const productMap=new Map(products.map(p=>[clean(p.sku),p]));
  const seen=new Set<string>();const prepared:Row[]=[];
  for(let i=0;i<rows.length;i++){const x=rows[i];const location=locations.find(l=>clean(l.code).toUpperCase()===clean(x.location).toUpperCase());
   if(!location){errors.push(`Fila ${i+1}: ubicación ${clean(x.location)} no existe en ${clean(warehouse.name)}. Créala primero en Maestros y ubicaciones.`);continue;}
   let product=productMap.get(clean(x.sku));
   if(!product){const id=await rpc(c.url,c.headers,'wms_create_product',{s:clean(x.sku),d:clean(x.description),n:x.net_kg_per_unit??null,g:x.gross_kg_per_unit??null,u:x.units_per_package??null,c:x.package_code??null});product={id,sku:clean(x.sku),description:clean(x.description)};productMap.set(clean(x.sku),product);}
   const key=[product.id,warehouse.id,location.id,clean(x.lot),clean(x.sscc)].join('|');
   if(seen.has(key)){errors.push(`Fila ${i+1}: registro duplicado dentro del Excel (SKU/lote/ubicación/SSCC).`);continue;}seen.add(key);
   prepared.push({...x,product_id:product.id,location_id:location.id});
  }
  if(errors.length)return NextResponse.json({error:'No se inició la importación. Corrige las filas indicadas.',details:errors.slice(0,100),totalErrors:errors.length},{status:400});
  const service=process.env.SUPABASE_SERVICE_ROLE_KEY;if(!service)throw new Error('Falta configurar la clave administrativa del WMS.');
  const adminHeaders={apikey:service,Authorization:`Bearer ${service}`,'Content-Type':'application/json'};
  const existingRes=await fetch(new URL('/rest/v1/wms_inventory?select=id,product_id,warehouse_id,location_id,lot,logistic_unit_id&warehouse_id=eq.'+encodeURIComponent(String(warehouse.id)),c.url),{headers:adminHeaders,cache:'no-store'});
  if(!existingRes.ok)throw new Error('No se pudo comprobar si el inventario ya existe.');
  const existing=await existingRes.json() as Row[];
  const existingKeys=new Set(existing.map(v=>[v.product_id,v.warehouse_id,v.location_id,v.lot,v.logistic_unit_id||''].join('|')));
  const duplicate=prepared.find((x)=>existingKeys.has([x.product_id,warehouse.id,x.location_id,clean(x.lot),x.sscc?'PENDING':''].join('|')));
  if(duplicate)return NextResponse.json({error:'La carga fue detenida porque ya existe stock para una combinación de artículo/lote/ubicación. No se sumó ni sobrescribió inventario. Revisa el SKU '+clean(duplicate.sku)+'.'},{status:409});
  const parentMap=new Map<string,string>();const lines:Row[]=[];const postImport:Row[]=[];
  for(let i=0;i<prepared.length;i++){const x=prepared[i];let parentId:string|null=null;
   if(clean(x.parent_sscc)){const parentCode=clean(x.parent_sscc).toUpperCase();if(!parentMap.has(parentCode)){const id=await rpc(c.url,c.headers,'wms_create_logistic_unit',{code:parentCode,scheme:'INTERNAL'});parentMap.set(parentCode,String(id));}parentId=parentMap.get(parentCode)!;}
   const code=clean(x.sscc).toUpperCase()||'INT-PALLET-'+Date.now().toString(36).toUpperCase()+'-'+String(i+1).padStart(5,'0');
   const lu=await rpc(c.url,c.headers,'wms_create_logistic_unit',{code,scheme:'INTERNAL'});
   if(parentId){const patch=await fetch(new URL('/rest/v1/wms_logistic_units?id=eq.'+encodeURIComponent(String(lu)),c.url),{method:'PATCH',headers:{...adminHeaders,Prefer:'return=minimal'},body:JSON.stringify({sscc_parent_id:parentId}),cache:'no-store'});if(!patch.ok)throw new Error('No se pudo vincular el SSCC padre en la fila '+(i+1));}
   lines.push({product_id:x.product_id,location_id:x.location_id,logistic_unit_id:lu,lot:clean(x.lot),quantity:Number(x.quantity),net_kg:Number(x.net_kg||0),gross_kg:Number(x.gross_kg||0),manufactured_on:x.manufactured_on||null,expires_on:x.expires_on||null,package_count:Number(x.package_count||0),package_code:clean(x.package_code)||null});
   postImport.push({product_id:x.product_id,location_id:x.location_id,logistic_unit_id:lu,lot:clean(x.lot),reserved_units:Number(x.reserved||0),received_on:x.received_on||null,info1:x.info1??null,info2:x.info2??null,package_count:Number(x.package_count||0),package_code:clean(x.package_code)||null});
  }
  const receipt='IMP-'+new Date().toISOString().replace(/[-:.TZ]/g,'').slice(0,14)+'-'+Math.random().toString(36).slice(2,6).toUpperCase();
  const receiptId=await rpc(c.url,c.headers,'wms_receive_goods',{r:receipt,w:warehouse.id,lines,ref:'Importación masiva Excel'});
  for(const meta of postImport){const q=new URLSearchParams({product_id:'eq.'+meta.product_id,warehouse_id:'eq.'+warehouse.id,location_id:'eq.'+meta.location_id,logistic_unit_id:'eq.'+meta.logistic_unit_id,lot:'eq.'+meta.lot});
   const patch=await fetch(new URL('/rest/v1/wms_inventory?'+q.toString(),c.url),{method:'PATCH',headers:{...adminHeaders,Prefer:'return=minimal'},body:JSON.stringify({reserved_units:meta.reserved_units,...(meta.received_on?{received_on:meta.received_on}:{}),info1:meta.info1,info2:meta.info2,package_count:meta.package_count,package_code:meta.package_code}),cache:'no-store'});
   if(!patch.ok)throw new Error('El stock se recibió, pero falló la actualización de datos complementarios. Revisa el inventario antes de repetir la importación.');
  }
  return NextResponse.json({ok:true,receipt_no:receipt,receipt_id:receiptId,warehouse:warehouse.name,imported:prepared.length},{status:201});
 }catch(e){return NextResponse.json({error:e instanceof Error?e.message:'Error interno al importar'},{status:400})}
}
