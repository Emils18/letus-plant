begin;

-- A buyer's "sent" tap only requests verification; the farmer's confirmation
-- is the step that marks a direct GCash transfer as paid.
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
    and lower(status::text) = 'pending'
    and payment_method = 'GCash'
    and payment_status = 'Unpaid';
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
    and lower(status::text) = 'pending'
    and payment_method = 'GCash'
    and payment_status = 'Awaiting Farmer Confirmation';
  get diagnostics changed_rows = row_count;
  return changed_rows = 1;
end;
$function$;

-- Buyers can cancel a still-pending, unpaid order. Return the reserved stock
-- in the same transaction so cancelled orders do not hide available products.
create or replace function public.buyer_cancel_unpaid_order(p_order_id uuid)
returns boolean
language plpgsql
security definer
set search_path = public
as $function$
declare
  cancelled_order_id uuid;
begin
  if not exists (
    select 1 from public.users u
    where u.id = auth.uid() and lower(u.role::text) = 'buyer'
  ) then
    return false;
  end if;

  update public.orders
  set status = 'Cancelled', delivery_status = 'Cancelled', updated_at = now()
  where id = p_order_id and user_id = auth.uid()
    and lower(status::text) = 'pending'
    and payment_status = 'Unpaid'
  returning id into cancelled_order_id;

  if cancelled_order_id is null then
    return false;
  end if;

  update public.products p
  set stock = coalesce(p.stock, 0) + item.quantity,
      status = 'Available',
      updated_at = now()
  from public.order_items item
  where item.order_id = cancelled_order_id
    and p.id = item.product_id;

  return true;
end;
$function$;

revoke all on function public.buyer_cancel_unpaid_order(uuid) from public, anon;
grant execute on function public.buyer_cancel_unpaid_order(uuid) to authenticated;

-- Even direct database updates cannot move an unpaid GCash order into
-- confirmation, preparation, shipping, or delivery.
create or replace function public.require_gcash_payment_before_processing()
returns trigger
language plpgsql
set search_path = public
as $function$
begin
  if lower(coalesce(old.payment_method::text, '')) = 'gcash'
     and lower(coalesce(old.payment_status::text, 'unpaid')) <> 'paid'
     and (
       (new.status is distinct from old.status
         and lower(coalesce(new.status::text, '')) not in ('cancelled', 'canceled'))
       or
       (new.delivery_status is distinct from old.delivery_status
         and lower(coalesce(new.delivery_status::text, '')) not in ('cancelled', 'canceled'))
     ) then
    raise exception 'Confirm the GCash payment before processing this order.'
      using errcode = '42501';
  end if;
  return new;
end;
$function$;

drop trigger if exists greenguard_require_gcash_payment_before_processing on public.orders;
create trigger greenguard_require_gcash_payment_before_processing
before update of status, delivery_status on public.orders
for each row execute function public.require_gcash_payment_before_processing();

notify pgrst, 'reload schema';
commit;
