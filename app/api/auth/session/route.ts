import {NextRequest,NextResponse} from 'next/server';
export const runtime='nodejs';
export async function GET(req:NextRequest){
 const url=process.env.NEXT_PUBLIC_SUPABASE_URL,key=process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY,token=req.cookies.get('wms_access_token')?.value;
 if(!url||!key||!token)return NextResponse.json({authenticated:false},{status:401});
 const headers={apikey:key,Authorization:`Bearer ${token}`};
 const auth=await fetch(new URL('/auth/v1/user',url),{headers,cache:'no-store'});
 if(!auth.ok)return NextResponse.json({authenticated:false},{status:401});
 const user=await auth.json();
 const r=await fetch(new URL('/rest/v1/wms_profiles?select=username,display_name,role,active,permissions&id=eq.'+encodeURIComponent(user.id),url),{headers,cache:'no-store'});
 const rows=await r.json(); const p=rows[0];
 if(!p?.active)return NextResponse.json({authenticated:false},{status:403});
 return NextResponse.json({authenticated:true,profile:p});
}