-- 1. Add pack, strip, tabs columns to bill_items
ALTER TABLE public.bill_items ADD COLUMN IF NOT EXISTS pack INTEGER DEFAULT 0;
ALTER TABLE public.bill_items ADD COLUMN IF NOT EXISTS strip INTEGER DEFAULT 0;
ALTER TABLE public.bill_items ADD COLUMN IF NOT EXISTS tabs INTEGER DEFAULT 0;

-- 2. Replace the create_bill_transaction RPC function
CREATE OR REPLACE FUNCTION public.create_bill_transaction(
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
  p_customer_gstin text default null,
  p_customer_pan text default null
)
RETURNS uuid
LANGUAGE plpgsql
SECURITY DEFINER
AS $$
DECLARE
  v_bill_id uuid;
  v_item jsonb;
  v_med_id bigint;
  v_qty numeric;
  v_pack integer;
  v_strip integer;
  v_tabs integer;
  v_current_stock_loose numeric;
  v_current_stock_packets numeric;
  v_current_stock_tabs numeric;
  v_units_per_packet numeric;
  v_tabs_per_strip numeric;
  v_total_stock numeric;
  v_new_total_stock numeric;
  v_new_packets numeric;
  v_new_loose numeric;
  v_new_tabs numeric;
  v_remaining_strips numeric;
BEGIN
  -- 1. Insert Bill Header
  INSERT INTO public.bills (
    invoice_number, customer_name, customer_phone, doctor_name, 
    total_amount, total_profit, payment_mode, user_id, seller_dl_number,
    total_gst, seller_gstin, is_gst, customer_address, customer_gstin, customer_pan
  ) VALUES (
    p_invoice_number, p_customer_name, p_customer_phone, p_doctor_name, 
    p_total_amount, p_total_profit, p_payment_mode, auth.uid(), p_seller_dl_number,
    p_total_gst, p_seller_gstin, p_is_gst, p_customer_address, p_customer_gstin, p_customer_pan
  ) RETURNING id INTO v_bill_id;

  -- 2. Process Items
  FOR v_item IN SELECT * FROM jsonb_array_elements(p_items)
  LOOP
    v_med_id := (v_item->>'id')::bigint;
    v_qty := (v_item->>'cartQuantity')::numeric;
    v_pack := coalesce((v_item->>'cartBoxes')::integer, 0);
    v_strip := coalesce((v_item->>'cartStrips')::integer, 0);
    v_tabs := coalesce((v_item->>'cartTabs')::integer, 0);

    -- Insert Bill Item
    INSERT INTO public.bill_items (
      bill_id, medicine_id, medicine_name, batch_no, expiry_date, 
      quantity, mrp, selling_price, hsn_code, gst_rate, gst_amount,
      pack, strip, tabs
    ) VALUES (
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
      coalesce((v_item->>'gst_amount')::numeric, 0),
      v_pack,
      v_strip,
      v_tabs
    );

    -- 3. Update Inventory Stock
    -- Get current stock details
    SELECT stock_loose, stock_packets, stock_tabs, units_per_packet, tabs_per_strip 
    INTO v_current_stock_loose, v_current_stock_packets, v_current_stock_tabs, v_units_per_packet, v_tabs_per_strip
    FROM public.medicines WHERE id = v_med_id;

    -- Default missing values to 1 for calculations
    v_tabs_per_strip := coalesce(v_tabs_per_strip, 1);
    v_units_per_packet := coalesce(v_units_per_packet, 1);
    v_current_stock_tabs := coalesce(v_current_stock_tabs, 0);

    -- Calculate total absolute tabs
    v_total_stock := (v_current_stock_packets * v_units_per_packet * v_tabs_per_strip) 
                   + (v_current_stock_loose * v_tabs_per_strip) 
                   + v_current_stock_tabs;

    v_new_total_stock := v_total_stock - v_qty;

    IF v_new_total_stock < 0 THEN
      RAISE EXCEPTION 'Insufficient stock for medicine %', (v_item->>'name');
    END IF;

    -- Convert back to boxes, strips, tabs
    v_new_tabs := v_new_total_stock % v_tabs_per_strip;
    v_remaining_strips := floor(v_new_total_stock / v_tabs_per_strip);
    
    v_new_loose := v_remaining_strips % v_units_per_packet;
    v_new_packets := floor(v_remaining_strips / v_units_per_packet);

    -- Update medicine record
    UPDATE public.medicines 
    SET stock_packets = v_new_packets,
        stock_loose = v_new_loose,
        stock_tabs = v_new_tabs
    WHERE id = v_med_id;
    
  END LOOP;

  RETURN v_bill_id;
END;
$$;
