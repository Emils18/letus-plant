begin;

-- Confirming receipt of a buyer's GCash transfer moves the order directly
-- into Confirmed. The farmer's next action is Mark as preparing; there is
-- no second Accept order step after payment.
alter table public.orders
  add column if not exists gcash_stock_reserved boolean not null default true;

create or replace function public.farmer_confirm_gcash_received(p_order_id uuid)
returns boolean
language plpgsql
security definer
set search_path = public
as $function$
declare
  order_row public.orders%rowtype;
  item_count integer;
  available_count integer;
begin
  select * into order_row
  from public.orders
  where id = p_order_id and farmer_id = auth.uid()
  for update;

  if not found
     or lower(order_row.status::text) <> 'pending'
     or lower(order_row.payment_method::text) <> 'gcash'
     or order_row.payment_status <> 'Awaiting Farmer Confirmation' then
    return false;
  end if;

  if not coalesce(order_row.gcash_stock_reserved, false) then
    perform p.id
    from public.products p
    join public.order_items i on i.product_id = p.id and i.order_id = p_order_id
    order by p.id
    for update of p;

    select count(*) into item_count
    from public.order_items
    where order_id = p_order_id;

    select count(*) into available_count
    from public.order_items i
    join public.products p on p.id = i.product_id
    where i.order_id = p_order_id
      and p.farmer_id = order_row.farmer_id
      and p.archived_at is null
      and p.stock >= i.quantity;

    if item_count = 0 or available_count <> item_count then
      return false;
    end if;

    update public.products p
    set stock = p.stock - i.quantity,
        updated_at = now()
    from public.order_items i
    where i.order_id = p_order_id and i.product_id = p.id;
  end if;

  -- Mark payment first because the existing guard blocks unpaid orders from
  -- changing status. Both updates run in this transaction.
  update public.orders
  set payment_status = 'Paid', gcash_stock_reserved = true, updated_at = now()
  where id = p_order_id;

  update public.orders
  set status = 'Confirmed', delivery_status = 'Confirmed', updated_at = now()
  where id = p_order_id;

  return true;
end;
$function$;

revoke all on function public.farmer_confirm_gcash_received(uuid) from public, anon;
grant execute on function public.farmer_confirm_gcash_received(uuid) to authenticated;

-- Allow buyer cancellation for unpaid orders in web and mobile checkout,
-- including legacy mobile orders that stored the in-person payment label.
create or replace function public.buyer_cancel_unpaid_order(p_order_id uuid)
returns boolean
language plpgsql
security definer
set search_path = public
as $function$
declare
  cancelled_order public.orders%rowtype;
begin
  if not exists (
    select 1 from public.users u
    where u.id = auth.uid() and lower(u.role::text) = 'buyer'
  ) then
    return false;
  end if;

  update public.orders
  set status = 'Cancelled', delivery_status = 'Cancelled', updated_at = now()
  where id = p_order_id
    and user_id = auth.uid()
    and lower(status::text) = 'pending'
    and lower(coalesce(payment_status::text, 'unpaid')) in ('unpaid', 'to be agreed in person')
  returning * into cancelled_order;

  if not found then
    return false;
  end if;

  -- GCash stock is held only after payment confirmation. Do not return stock
  -- for a pending GCash order that never reserved it.
  if lower(coalesce(cancelled_order.payment_method::text, '')) <> 'gcash'
     or coalesce(cancelled_order.gcash_stock_reserved, false) then
    update public.products p
    set stock = coalesce(p.stock, 0) + item.quantity,
        status = 'Available',
        updated_at = now()
    from public.order_items item
    where item.order_id = cancelled_order.id
      and p.id = item.product_id;
  end if;

  return true;
end;
$function$;

revoke all on function public.buyer_cancel_unpaid_order(uuid) from public, anon;
grant execute on function public.buyer_cancel_unpaid_order(uuid) to authenticated;

-- Repair orders where payment was already confirmed but status stayed Pending.
update public.orders
set status = 'Confirmed', delivery_status = 'Confirmed', updated_at = now()
where lower(coalesce(payment_method::text, '')) = 'gcash'
  and lower(coalesce(payment_status::text, '')) = 'paid'
  and lower(coalesce(status::text, '')) = 'pending';

notify pgrst, 'reload schema';
commit;
