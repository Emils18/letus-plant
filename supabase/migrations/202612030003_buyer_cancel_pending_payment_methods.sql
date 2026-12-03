begin;

-- Keep the existing buyer cancellation flow, but recognize payment method
-- labels stored in payment_status before the buyer has actually paid. Keep
-- cancellation available through farmer order steps until payment is submitted.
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
  set status = 'Cancelled',
      delivery_status = 'Cancelled',
      payment_status = 'Cancelled',
      updated_at = now()
  where id = p_order_id
    and user_id = auth.uid()
    and lower(coalesce(status::text, '')) not in ('cancelled', 'canceled')
    and lower(coalesce(payment_status::text, 'unpaid')) in (
      'unpaid',
      'to be agreed in person',
      'gcash',
      'cash on delivery',
      'cash on pickup'
    )
  returning * into cancelled_order;

  if not found then
    return false;
  end if;

  -- Cash orders reserve stock at checkout. GCash stock is reserved only after
  -- payment confirmation, so return it only when the order actually held it.
  if lower(coalesce(cancelled_order.payment_method::text, '')) <> 'gcash'
     or coalesce(cancelled_order.gcash_stock_reserved, false) then
    update public.products p
    set stock = coalesce(p.stock, 0) + cancelled_items.quantity,
        status = case when p.archived_at is null then 'Available' else p.status end,
        updated_at = now()
    from (
      select oi.product_id, sum(oi.quantity)::integer as quantity
      from public.order_items oi
      where oi.order_id = cancelled_order.id and oi.product_id is not null
      group by oi.product_id
    ) cancelled_items
    where p.id = cancelled_items.product_id;
  end if;

  return true;
end;
$function$;

revoke all on function public.buyer_cancel_unpaid_order(uuid) from public, anon;
grant execute on function public.buyer_cancel_unpaid_order(uuid) to authenticated;

notify pgrst, 'reload schema';
commit;
