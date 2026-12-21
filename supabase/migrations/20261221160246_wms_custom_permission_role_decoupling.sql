create or replace function public.wms_has_role(a public.wms_role[])
returns boolean language sql stable security definer set search_path to 'public','auth'
as $$ select public.wms_is_active() $$;
revoke all on function public.wms_audit(text,text,text,jsonb,jsonb) from public,anon,authenticated;
