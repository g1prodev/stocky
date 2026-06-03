-- Alter profiles to ensure address, pincode, and gstin columns exist
do $$
begin
  if not exists (select 1 from information_schema.columns where table_name = 'profiles' and column_name = 'address') then
    alter table profiles add column address text;
  end if;
  if not exists (select 1 from information_schema.columns where table_name = 'profiles' and column_name = 'pincode') then
    alter table profiles add column pincode text;
  end if;
  if not exists (select 1 from information_schema.columns where table_name = 'profiles' and column_name = 'gstin') then
    alter table profiles add column gstin text;
  end if;
end $$;

-- Alter medicines table
alter table medicines add column if not exists hsn_code text;
alter table medicines add column if not exists gst_rate numeric default 12;

-- Alter universal_medicines table
alter table universal_medicines add column if not exists hsn_code text;
alter table universal_medicines add column if not exists gst_rate numeric default 12;

-- Alter bills table
alter table bills add column if not exists total_gst numeric default 0;
alter table bills add column if not exists seller_gstin text;
alter table bills add column if not exists is_gst boolean default true;
alter table bills add column if not exists customer_address text;
alter table bills add column if not exists customer_gstin text;

-- Alter bill_items table
alter table bill_items add column if not exists hsn_code text;
alter table bill_items add column if not exists gst_rate numeric default 0;
alter table bill_items add column if not exists gst_amount numeric default 0;

-- Update the create_bill_transaction function to handle GST and customer details
create or replace function create_bill_transaction(
  p_customer_name text,
  p_customer_phone text,
  p_doctor_name text,
  p_total_amount numeric,
  p_total_profit numeric,
  p_payment_mode text,
  p_items jsonb,
  p_invoice_number text,
  p_seller_dl_number text default null,
  p_total_gst numeric default 0,
  p_seller_gstin text default null,
  p_is_gst boolean default true,
  p_customer_address text default null,
  p_customer_gstin text default null
)
returns uuid
language plpgsql
security definer
as $$
declare
  v_bill_id uuid;
  v_item jsonb;
  v_med_id bigint;
  v_qty numeric;
  v_current_stock_loose numeric;
  v_current_stock_packets numeric;
  v_units_per_packet numeric;
  v_total_stock numeric;
  v_new_total_stock numeric;
  v_new_packets numeric;
  v_new_loose numeric;
begin
  -- 1. Insert Bill Header
  insert into bills (
    invoice_number, customer_name, customer_phone, doctor_name, 
    total_amount, total_profit, payment_mode, user_id, seller_dl_number,
    total_gst, seller_gstin, is_gst, customer_address, customer_gstin
  ) values (
    p_invoice_number, p_customer_name, p_customer_phone, p_doctor_name, 
    p_total_amount, p_total_profit, p_payment_mode, auth.uid(), p_seller_dl_number,
    p_total_gst, p_seller_gstin, p_is_gst, p_customer_address, p_customer_gstin
  ) returning id into v_bill_id;

  -- 2. Process Items
  for v_item in select * from jsonb_array_elements(p_items)
  loop
    v_med_id := (v_item->>'id')::bigint;
    v_qty := (v_item->>'cartQuantity')::numeric;

    -- Insert Bill Item
    insert into bill_items (
      bill_id, medicine_id, medicine_name, batch_no, expiry_date, 
      quantity, mrp, selling_price, hsn_code, gst_rate, gst_amount
    ) values (
      v_bill_id, 
      v_med_id,
      v_item->>'name',
      v_item->>'batch_no',
      (v_item->>'expiry_date')::date,
      v_qty,
      (v_item->>'mrp')::numeric,
      (v_item->>'sellingPrice')::numeric,
      v_item->>'hsn_code',
      coalesce((v_item->>'gst_rate')::numeric, 0),
      coalesce((v_item->>'gst_amount')::numeric, 0)
    );

    -- 3. Update Inventory Stock
    -- Get current stock details
    select stock_loose, stock_packets, units_per_packet 
    into v_current_stock_loose, v_current_stock_packets, v_units_per_packet
    from medicines where id = v_med_id;

    -- Calculate total loose units available
    v_total_stock := (v_current_stock_packets * v_units_per_packet) + v_current_stock_loose;
    
    -- Calculate new total stock
    v_new_total_stock := v_total_stock - v_qty;

    if v_new_total_stock < 0 then
      raise exception 'Insufficient stock for medicine %', (v_item->>'name');
    end if;

    -- Convert back to packets + loose
    v_new_packets := floor(v_new_total_stock / v_units_per_packet);
    v_new_loose := v_new_total_stock % v_units_per_packet;

    -- Update medicine record
    update medicines 
    set stock_packets = v_new_packets,
        stock_loose = v_new_loose
    where id = v_med_id;
    
  end loop;

  return v_bill_id;
end;
$$;
