begin;

-- Direct farmer GCash flow: buyers may pay as soon as checkout creates the order.
-- The farmer confirms receipt only after the buyer reports the transfer.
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
    and payment_status in ('Unpaid', 'GCash');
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
  order_row public.orders%rowtype;
  item_count integer;
  available_count integer;
begin
  select * into order_row from public.orders
  where id = p_order_id and farmer_id = auth.uid()
  for update;

  if not found or lower(order_row.status::text) <> 'pending'
     or order_row.payment_method <> 'GCash'
     or order_row.payment_status <> 'Awaiting Farmer Confirmation' then
    return false;
  end if;

  if not coalesce(order_row.gcash_stock_reserved, false) then
    perform p.id
    from public.products p
    join public.order_items i on i.product_id = p.id and i.order_id = p_order_id
    order by p.id
    for update of p;

    select count(*) into item_count from public.order_items where order_id = p_order_id;
    select count(*) into available_count
    from public.order_items i
    join public.products p on p.id = i.product_id
    where i.order_id = p_order_id and p.farmer_id = order_row.farmer_id
      and p.archived_at is null and p.stock >= i.quantity;

    if item_count = 0 or available_count <> item_count then
      return false;
    end if;

    update public.products p
    set stock = p.stock - i.quantity,
        status = case when p.stock = i.quantity then 'Out of Stock' else 'Available' end,
        updated_at = now()
    from public.order_items i
    where i.order_id = p_order_id and i.product_id = p.id;
  end if;

  update public.orders
  set payment_status = 'Paid', gcash_stock_reserved = true, updated_at = now()
  where id = p_order_id;
  return true;
end;
$function$;

revoke all on function public.buyer_mark_gcash_sent(uuid) from public, anon;
grant execute on function public.buyer_mark_gcash_sent(uuid) to authenticated;
revoke all on function public.farmer_confirm_gcash_received(uuid) from public, anon;
grant execute on function public.farmer_confirm_gcash_received(uuid) to authenticated;

notify pgrst, 'reload schema';
commit;
