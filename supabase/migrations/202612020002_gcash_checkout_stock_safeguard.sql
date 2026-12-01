begin;

-- Existing orders have already reserved stock. New GCash orders do not reserve
-- stock until the farmer verifies receipt, preventing unpaid checkout spam from
-- making listings appear unavailable. This flag tracks whether stock was held.
alter table public.orders
  add column if not exists gcash_stock_reserved boolean not null default true,
  add column if not exists gcash_accepted_at timestamptz;

-- Keep the existing stock trigger for COD, but defer GCash stock deduction.
create or replace function public.take_stock_for_order_item()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
declare
  order_farmer_id uuid;
  order_payment_method text;
begin
  select o.farmer_id, o.payment_method into order_farmer_id, order_payment_method
  from public.orders o
  where o.id = new.order_id and o.user_id = auth.uid() and lower(o.status::text) = 'pending';

  if order_farmer_id is null or new.quantity is null or new.quantity < 1 then
    raise exception 'This order cannot reserve stock.' using errcode = '22023';
  end if;

  if order_payment_method = 'GCash' then
    return new;
  end if;

  update public.products p
  set stock = p.stock - new.quantity,
      status = case when p.stock = new.quantity then 'Out of Stock' else 'Available' end,
      updated_at = now()
  where p.id = new.product_id
    and p.farmer_id = order_farmer_id
    and p.archived_at is null
    and p.stock >= new.quantity;

  if not found then
    raise exception 'Some products are no longer available in the requested quantity.' using errcode = '22023';
  end if;
  return new;
end;
$$;

create or replace function public.place_marketplace_order(
  p_contact jsonb,
  p_items jsonb,
  p_single_farmer boolean
)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  buyer_id uuid := auth.uid();
  delivery_method_value text := p_contact->>'delivery_method';
  payment_method_value text := coalesce(nullif(btrim(p_contact->>'payment_method'), ''), '');
  requested_count integer;
  order_lines jsonb;
  farmers uuid[];
  farmer uuid;
  placed_order public.orders%rowtype;
  placed_orders jsonb := '[]'::jsonb;
begin
  if buyer_id is null or not exists (
    select from public.users u where u.id = buyer_id and lower(u.role::text) = 'buyer'
  ) then
    raise exception 'Sign in with a buyer account to place an order.' using errcode = '42501';
  end if;

  if delivery_method_value is null or delivery_method_value not in ('Delivery', 'Pickup')
    or coalesce(btrim(p_contact->>'shipping_name'), '') = ''
    or coalesce(btrim(p_contact->>'shipping_phone'), '') = ''
    or (delivery_method_value = 'Delivery' and (
      coalesce(btrim(p_contact->>'shipping_address'), '') = ''
      or coalesce(btrim(p_contact->>'city'), '') = ''
      or coalesce(btrim(p_contact->>'postal_code'), '') = ''
    )) then
    raise exception 'Fill in your contact and delivery details.' using errcode = '22023';
  end if;

  if not (
    (delivery_method_value = 'Delivery' and payment_method_value in ('Cash on Delivery', 'GCash'))
    or (delivery_method_value = 'Pickup' and payment_method_value in ('Cash on Pickup', 'GCash'))
  ) then
    raise exception 'Choose a payment method that matches your delivery option.' using errcode = '22023';
  end if;

  if jsonb_typeof(p_items) is distinct from 'array' then
    raise exception 'Your cart is empty.' using errcode = '22023';
  end if;
  if jsonb_array_length(p_items) = 0 or exists (
    select from jsonb_to_recordset(p_items) as item(product_id bigint, quantity integer)
    where item.product_id is null or item.product_id < 1 or item.quantity is null or item.quantity < 1
  ) then
    raise exception 'Check the products and quantities in your cart.' using errcode = '22023';
  end if;

  select count(distinct item.product_id) into requested_count
  from jsonb_to_recordset(p_items) as item(product_id bigint, quantity integer);

  -- Lock all requested products in ID order and use current database prices and stock.
  select jsonb_agg(to_jsonb(line)) into order_lines
  from (
    select p.id as product_id, p.farmer_id, p.name, p.price, requested.quantity
    from (
      select item.product_id, sum(item.quantity) as quantity
      from jsonb_to_recordset(p_items) as item(product_id bigint, quantity integer)
      group by item.product_id
    ) requested
    join public.products p on p.id = requested.product_id
    where p.archived_at is null and p.farmer_id is not null and p.price > 0 and p.stock >= requested.quantity
    order by p.id
    for update of p
  ) line;

  if coalesce(jsonb_array_length(order_lines), 0) <> requested_count then
    raise exception 'Some products are no longer available in the requested quantity.' using errcode = '22023';
  end if;

  select array_agg(distinct line.farmer_id) into farmers
  from jsonb_to_recordset(order_lines) as line(farmer_id uuid);
  if p_single_farmer and cardinality(farmers) > 1 then
    raise exception 'Please checkout products from one farmer at a time.' using errcode = '22023';
  end if;

  foreach farmer in array farmers loop
    insert into public.orders (
      user_id, farmer_id, email, status, delivery_status, shipping_name, shipping_phone,
      shipping_address, city, postal_code, payment_method, delivery_method, payment_status, gcash_stock_reserved,
      total_amount, confirmed_received
    )
    select buyer_id, farmer, nullif(btrim(p_contact->>'email'), ''), 'Pending', 'Pending',
      btrim(p_contact->>'shipping_name'), btrim(p_contact->>'shipping_phone'),
      case when delivery_method_value = 'Pickup' then 'Farm Pickup' else btrim(p_contact->>'shipping_address') end,
      case when delivery_method_value = 'Pickup' then 'Farm Pickup' else btrim(p_contact->>'city') end,
      case when delivery_method_value = 'Pickup' then '0000' else btrim(p_contact->>'postal_code') end,
      payment_method_value, delivery_method_value, 'Unpaid', payment_method_value <> 'GCash',
      sum(line.price * line.quantity) + case when p_single_farmer and delivery_method_value = 'Delivery' then 50 else 0 end,
      false
    from jsonb_to_recordset(order_lines) as line(farmer_id uuid, price numeric, quantity integer)
    where line.farmer_id = farmer
    returning * into placed_order;

    insert into public.order_items (order_id, product_id, product_name, price, price_at_time, quantity, subtotal)
    select placed_order.id, line.product_id, line.name, line.price, line.price, line.quantity, line.price * line.quantity
    from jsonb_to_recordset(order_lines) as line(product_id bigint, farmer_id uuid, name text, price numeric, quantity integer)
    where line.farmer_id = farmer
    order by line.product_id;

    placed_orders := placed_orders || jsonb_build_array(to_jsonb(placed_order));
  end loop;
  return placed_orders;
end;
$$;

revoke all on function public.place_marketplace_order(jsonb, jsonb, boolean) from public, anon;
grant execute on function public.place_marketplace_order(jsonb, jsonb, boolean) to authenticated;

-- Farmer acceptance is a separate gate before buyer payment details are exposed.
create or replace function public.farmer_accept_gcash_order(p_order_id uuid)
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
     or order_row.payment_status <> 'Unpaid' then
    return false;
  end if;

  if order_row.gcash_accepted_at is not null then
    return true;
  end if;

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

  update public.orders set gcash_accepted_at = now(), updated_at = now()
  where id = p_order_id;
  return true;
end;
$function$;

revoke all on function public.farmer_accept_gcash_order(uuid) from public, anon;
grant execute on function public.farmer_accept_gcash_order(uuid) to authenticated;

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
     or order_row.gcash_accepted_at is null
     or order_row.payment_status <> 'Awaiting Farmer Confirmation' then
    return false;
  end if;

  if not coalesce(order_row.gcash_stock_reserved, false) then
    -- Lock inventory in a stable order, then verify every item before deducting any.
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
    and gcash_accepted_at is not null
    and payment_status = 'Unpaid';
  get diagnostics changed_rows = row_count;
  return changed_rows = 1;
end;
$function$;

create or replace function public.buyer_cancel_unpaid_order(p_order_id uuid)
returns boolean
language plpgsql
security definer
set search_path = public
as $function$
declare
  order_row public.orders%rowtype;
begin
  if not exists (
    select 1 from public.users u
    where u.id = auth.uid() and lower(u.role::text) = 'buyer'
  ) then
    return false;
  end if;

  select * into order_row from public.orders
  where id = p_order_id and user_id = auth.uid()
  for update;

  if not found or lower(order_row.status::text) <> 'pending'
     or order_row.payment_status <> 'Unpaid' then
    return false;
  end if;

  update public.orders
  set status = 'Cancelled', delivery_status = 'Cancelled', gcash_stock_reserved = false, updated_at = now()
  where id = p_order_id;

  if order_row.gcash_stock_reserved then
    update public.products p
    set stock = coalesce(p.stock, 0) + item.quantity,
        status = 'Available', updated_at = now()
    from public.order_items item
    where item.order_id = p_order_id and p.id = item.product_id;
  end if;

  return true;
end;
$function$;

revoke all on function public.buyer_cancel_unpaid_order(uuid) from public, anon;
grant execute on function public.buyer_cancel_unpaid_order(uuid) to authenticated;

-- Block every order/delivery progression until a GCash transfer is verified.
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

-- GCash confirmation remains a manual check of the farmer's GCash account.
-- The database makes inventory reservation and payment confirmation atomic.
revoke all on function public.buyer_mark_gcash_sent(uuid) from public, anon;
revoke all on function public.farmer_confirm_gcash_received(uuid) from public, anon;
grant execute on function public.buyer_mark_gcash_sent(uuid) to authenticated;
grant execute on function public.farmer_confirm_gcash_received(uuid) to authenticated;
revoke all on function public.farmer_accept_gcash_order(uuid) from public, anon;
grant execute on function public.farmer_accept_gcash_order(uuid) to authenticated;

notify pgrst, 'reload schema';
commit;
