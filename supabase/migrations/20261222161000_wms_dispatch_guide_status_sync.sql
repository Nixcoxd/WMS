-- Keep the dispatch-guide status aligned with the actual order lifecycle.
alter table public.wms_dispatch_guides
  drop constraint if exists wms_dispatch_guides_status_check;
alter table public.wms_dispatch_guides
  add constraint wms_dispatch_guides_status_check
  check(status in ('pending','cancelled','dispatched'));

create or replace function public.wms_sync_dispatch_guide_order_status()
returns trigger
language plpgsql
security definer
set search_path to 'pg_catalog','public'
as $function$
begin
  if new.status is distinct from old.status
     and new.status::text in ('cancelled','dispatched') then
    update public.wms_dispatch_guides
      set status=new.status::text
      where order_id=new.id and status is distinct from new.status::text;
  end if;
  return new;
end
$function$;

revoke all on function public.wms_sync_dispatch_guide_order_status() from public,anon,authenticated;

drop trigger if exists wms_orders_sync_dispatch_guide_status on public.wms_orders;
create trigger wms_orders_sync_dispatch_guide_status
after update of status on public.wms_orders
for each row execute function public.wms_sync_dispatch_guide_order_status();

update public.wms_dispatch_guides g
set status=o.status::text
from public.wms_orders o
where o.id=g.order_id
  and o.status::text in ('cancelled','dispatched')
  and g.status is distinct from o.status::text;
