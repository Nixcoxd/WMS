import {NextRequest,NextResponse} from 'next/server';
export async function middleware(req:NextRequest){
 const path=req.nextUrl.pathname;
 if(path.startsWith('/api/auth/')||path==='/bootstrap'||path==='/api/health'||path.startsWith('/_next/')||path==='/favicon.ico')return NextResponse.next();
 const token=req.cookies.get('wms_access_token')?.value;
 if(!token)return (path==='/login'||path==='/setup')?NextResponse.next():NextResponse.redirect(new URL('/login',req.url));
 const url=process.env.NEXT_PUBLIC_SUPABASE_URL,key=process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY;
 if(!url||!key)return NextResponse.redirect(new URL('/login?reason=configuration',req.url));
 try{
  const headers={apikey:key,Authorization:`Bearer ${token}`};
  const auth=await fetch(new URL('/auth/v1/user',url),{headers,cache:'no-store'});
  if(auth.ok){
   const user=await auth.json();
   const p=await fetch(new URL('/rest/v1/wms_profiles?select=active&id=eq.'+encodeURIComponent(user.id),url),{headers,cache:'no-store'});
   const rows=await p.json();
   if(p.ok&&rows[0]?.active){if(path==='/login')return NextResponse.redirect(new URL('/',req.url));return NextResponse.next();}
  }
 }catch{/* fail closed */}
 const res=NextResponse.redirect(new URL('/login',req.url));
 for(const name of ['wms_access_token','wms_refresh_token'])res.cookies.set(name,'',{httpOnly:true,secure:process.env.NODE_ENV==='production',sameSite:'lax',path:'/',maxAge:0});
 return res;
}
export const config={matcher:['/((?!_next/static|_next/image|favicon.ico).*)']};