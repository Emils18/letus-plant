begin;

alter table public.users
  add column if not exists gcash_number text,
  add column if not exists gcash_qr_data_url text;

create or replace function public.get_buyer_gcash_details(p_order_id uuid)
returns table (
  farmer_name text,
  gcash_number text,
  gcash_qr_data_url text,
  total_amount numeric,
  payment_status text
)
language sql
security definer
set search_path = public
as $function$
  select coalesce(f.full_name, 'Farmer'), f.gcash_number, f.gcash_qr_data_url,
         o.total_amount, o.payment_status
  from public.orders o
  join public.users f on f.id = o.farmer_id
  where o.id = p_order_id
    and o.user_id = auth.uid()
    and o.payment_method = 'GCash'
    and lower(f.role::text) = 'farmer';
$function$;

revoke all on function public.get_buyer_gcash_details(uuid) from public;
grant execute on function public.get_buyer_gcash_details(uuid) to authenticated;

create or replace function public.buyer_mark_gcash_sent(p_order_id uuid)
returns boolean
language plpgsql
security definer
set search_path = public
as $function$
declare
  changed_rows integer;
begin
  update public.orders
  set payment_status = 'Awaiting Farmer Confirmation', updated_at = now()
  where id = p_order_id and user_id = auth.uid()
    and payment_method = 'GCash' and payment_status in ('GCash', 'Unpaid');
  get diagnostics changed_rows = row_count;
  return changed_rows = 1;
end;
$function$;

create or replace function public.farmer_confirm_gcash_received(p_order_id uuid)
returns boolean
language plpgsql
security definer
set search_path = public
as $function$
declare
  changed_rows integer;
begin
  update public.orders
  set payment_status = 'Paid', updated_at = now()
  where id = p_order_id and farmer_id = auth.uid()
    and payment_method = 'GCash'
    and payment_status = 'Awaiting Farmer Confirmation';
  get diagnostics changed_rows = row_count;
  return changed_rows = 1;
end;
$function$;

revoke all on function public.buyer_mark_gcash_sent(uuid) from public;
revoke all on function public.farmer_confirm_gcash_received(uuid) from public;
grant execute on function public.buyer_mark_gcash_sent(uuid) to authenticated;
grant execute on function public.farmer_confirm_gcash_received(uuid) to authenticated;

create or replace function public.farmer_has_gcash_details(p_farmer_id uuid)
returns boolean
language sql
security definer
set search_path = public
as $function$
  select exists (
    select 1 from public.users u
    where u.id = p_farmer_id and lower(u.role::text) = 'farmer'
      and nullif(btrim(u.gcash_number), '') is not null
      and nullif(btrim(u.gcash_qr_data_url), '') is not null
  );
$function$;

revoke all on function public.farmer_has_gcash_details(uuid) from public;
grant execute on function public.farmer_has_gcash_details(uuid) to authenticated;

comment on column public.users.gcash_number is
  'Farmer GCash number shown to buyers for direct manual payment.';
comment on column public.users.gcash_qr_data_url is
  'Farmer-uploaded GCash QR image encoded as a compact data URL.';

notify pgrst, 'reload schema';
commit;
