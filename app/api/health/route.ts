import {NextResponse} from 'next/server';
export const runtime='nodejs';export const dynamic='force-dynamic';
export async function GET(){
 const url=process.env.NEXT_PUBLIC_SUPABASE_URL,key=process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY;
 if(!url||!key)return NextResponse.json({configured:false,databaseReady:false,status:'not_configured'});
 try{
  const r=await fetch(new URL('/rest/v1/wms_warehouses?select=id&limit=0',url),{headers:{apikey:key,Authorization:`Bearer ${key}`},cache:'no-store'});
  if(r.ok||r.status===401||r.status===403)return NextResponse.json({configured:true,databaseReady:true,status:'reachable'});
  if(r.status===404||r.status===400)return NextResponse.json({configured:true,databaseReady:false,status:'schema_missing'});
  return NextResponse.json({configured:true,databaseReady:false,status:'connection_error'});
 }catch{return NextResponse.json({configured:true,databaseReady:false,status:'connection_error'});}
}