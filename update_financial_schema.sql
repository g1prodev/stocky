-- =========================================
-- double-entry-financial-system-update.sql
-- =========================================

-- 1. MEDICINES Table Updates (Investment Tracking)
ALTER TABLE medicines 
ADD COLUMN IF NOT EXISTS investment_status text DEFAULT 'pending';

-- 2. BILLS Table Updates (Sales Validation)
ALTER TABLE bills 
ADD COLUMN IF NOT EXISTS profit_status text DEFAULT 'pending';

-- 3. BILL_ITEMS Table Updates (Cost Snapshot)
ALTER TABLE bill_items 
ADD COLUMN IF NOT EXISTS purchase_price numeric;

-- 4. RETURNS Table Updates (Wholesaler Returns)
ALTER TABLE returns 
ADD COLUMN IF NOT EXISTS return_rate numeric,
ADD COLUMN IF NOT EXISTS purchase_price numeric,
ADD COLUMN IF NOT EXISTS financial_status text DEFAULT 'pending';

-- 5. CUSTOMER_RETURNS Table (New Table)
CREATE TABLE IF NOT EXISTS customer_returns (
  id uuid DEFAULT uuid_generate_v4() PRIMARY KEY,
  bill_id uuid REFERENCES bills(id),
  medicine_id bigint REFERENCES medicines(id), -- FIXED: Changed to bigint
  refund_amount numeric NOT NULL,
  financial_status text DEFAULT 'pending',
  created_at timestamp with time zone DEFAULT timezone('utc'::text, now()) NOT NULL
);

-- =========================================
-- RPC UPDATES
-- =========================================

-- DROP old functions to ensure clean replace
DROP FUNCTION IF EXISTS create_bill_transaction(text, text, text, numeric, numeric, text, jsonb);
DROP FUNCTION IF EXISTS create_return_transaction_v3(text, text, text, text, numeric, numeric, numeric, numeric, text);

-- UPDATED: create_bill_transaction
-- Captures `purchase_price` snapshot at moment of sale
CREATE OR REPLACE FUNCTION create_bill_transaction(
  p_customer_name text,
  p_customer_phone text,
  p_doctor_name text,
  p_total_amount numeric,
  p_total_profit numeric,
  p_payment_mode text,
  p_items jsonb
)
RETURNS uuid
LANGUAGE plpgsql
SECURITY DEFINER
AS $$
DECLARE
  v_bill_id uuid;
  v_item jsonb;
  v_med_id bigint; -- FIXED: Changed to bigint
  v_qty numeric;
  v_current_stock_loose numeric;
  v_current_stock_packets numeric;
  v_units_per_packet numeric;
  v_total_stock numeric;
  v_new_total_stock numeric;
  v_new_packets numeric;
  v_new_loose numeric;
  v_purchase_price numeric; -- STORE Snapshot
BEGIN
  -- 1. Insert Bill Header
  INSERT INTO bills (
    customer_name, customer_phone, doctor_name, 
    total_amount, total_profit, payment_mode, user_id, profit_status
  ) VALUES (
    p_customer_name, p_customer_phone, p_doctor_name, 
    p_total_amount, p_total_profit, p_payment_mode, auth.uid(), 'pending'
  ) RETURNING id INTO v_bill_id;

  -- 2. Process Items
  FOR v_item IN SELECT * FROM jsonb_array_elements(p_items)
  LOOP
    v_med_id := (v_item->>'id')::bigint; -- FIXED: Cast to bigint
    v_qty := (v_item->>'cartQuantity')::numeric;

    -- FETCH CURRENT PURCHASE PRICE
    SELECT purchase_price, stock_loose, stock_packets, units_per_packet 
    INTO v_purchase_price, v_current_stock_loose, v_current_stock_packets, v_units_per_packet
    FROM medicines WHERE id = v_med_id;

    -- Insert Bill Item with Purchase Price Snapshot
    INSERT INTO bill_items (
      bill_id, medicine_id, medicine_name, batch_no, expiry_date, 
      quantity, mrp, selling_price, purchase_price
    ) VALUES (
      v_bill_id, 
      v_med_id,
      v_item->>'name',
      v_item->>'batch_no',
      (v_item->>'expiry_date')::date,
      v_qty,
      (v_item->>'mrp')::numeric,
      (v_item->>'sellingPrice')::numeric,
      v_purchase_price -- CRITICAL: Saved here
    );

    -- 3. Update Inventory Stock
    v_total_stock := (v_current_stock_packets * v_units_per_packet) + v_current_stock_loose;
    v_new_total_stock := v_total_stock - v_qty;

    IF v_new_total_stock < 0 THEN
      RAISE EXCEPTION 'Insufficient stock for medicine %', (v_item->>'name');
    END IF;

    v_new_packets := floor(v_new_total_stock / v_units_per_packet);
    v_new_loose := v_new_total_stock % v_units_per_packet;

    UPDATE medicines 
    SET stock_packets = v_new_packets,
        stock_loose = v_new_loose
    WHERE id = v_med_id;
    
  END LOOP;

  RETURN v_bill_id;
END;
$$;

-- UPDATED: create_return_transaction_v3
-- Captures `purchase_price` snapshot + `return_rate`
CREATE FUNCTION create_return_transaction_v3(
  p_user_id text,
  p_medicine_id text,
  p_medicine_name text,
  p_batch_no text,
  p_quantity_packets numeric,
  p_quantity_loose numeric,
  p_return_rate numeric,
  p_total_refund_amount numeric,
  p_reason text
)
RETURNS uuid
LANGUAGE plpgsql
SECURITY DEFINER
AS $$
DECLARE
  v_return_id uuid;
  v_current_packets numeric;
  v_current_loose numeric;
  v_purchase_price numeric; -- Snapshot
BEGIN
  -- Fetch current purchase price for snapshot
  SELECT purchase_price, stock_packets, stock_loose 
  INTO v_purchase_price, v_current_packets, v_current_loose
  FROM medicines WHERE id::text = p_medicine_id;

  IF v_current_packets IS NULL THEN
    RAISE EXCEPTION 'Medicine not found with id: %', p_medicine_id;
  END IF;

  -- 1. Insert into returns table
  INSERT INTO returns (
    user_id,
    medicine_name,
    batch_no,
    quantity_returned_packets,
    quantity_returned_loose,
    return_rate,
    purchase_price, -- Snapshot
    total_refund_amount,
    reason,
    status,
    financial_status,
    return_date
  ) VALUES (
    p_user_id::uuid,
    p_medicine_name,
    p_batch_no,
    p_quantity_packets,
    p_quantity_loose,
    p_return_rate,
    v_purchase_price, -- CRITICAL: Saved here
    p_total_refund_amount,
    p_reason,
    'approved', -- Inventory status (approved means stock removed)
    'pending',  -- Financial status (pending approval from admin)
    NOW()
  ) RETURNING id INTO v_return_id;

  -- 2. Update stock in medicines table
  IF (v_current_packets < p_quantity_packets) OR (v_current_loose < p_quantity_loose) THEN
    RAISE EXCEPTION 'Insufficient stock. Current: % packets, % loose. Requested: % packets, % loose', 
      v_current_packets, v_current_loose, p_quantity_packets, p_quantity_loose;
  END IF;

  UPDATE medicines
  SET 
    stock_packets = stock_packets - p_quantity_packets,
    stock_loose = stock_loose - p_quantity_loose
  WHERE id::text = p_medicine_id;

  RETURN v_return_id;
END;
$$;

-- Grants
GRANT EXECUTE ON FUNCTION create_bill_transaction(text, text, text, numeric, numeric, text, jsonb) TO authenticated;
GRANT EXECUTE ON FUNCTION create_bill_transaction(text, text, text, numeric, numeric, text, jsonb) TO anon;
GRANT EXECUTE ON FUNCTION create_bill_transaction(text, text, text, numeric, numeric, text, jsonb) TO service_role;

GRANT EXECUTE ON FUNCTION create_return_transaction_v3(text, text, text, text, numeric, numeric, numeric, numeric, text) TO authenticated;
GRANT EXECUTE ON FUNCTION create_return_transaction_v3(text, text, text, text, numeric, numeric, numeric, numeric, text) TO anon;
GRANT EXECUTE ON FUNCTION create_return_transaction_v3(text, text, text, text, numeric, numeric, numeric, numeric, text) TO service_role;

-- =========================================
-- 6. AUTOMATED INVESTMENT TRACKING (Triggers)
-- =========================================

-- Add the lifetime tracker column
ALTER TABLE medicines 
ADD COLUMN IF NOT EXISTS total_quantity_added numeric DEFAULT 0;

-- Function to handle investment logic
CREATE OR REPLACE FUNCTION handle_medicine_investment()
RETURNS TRIGGER 
LANGUAGE plpgsql
AS $$
DECLARE
  v_new_total numeric;
  v_old_total numeric;
  v_diff numeric;
BEGIN
  -- CALC NEW TOTAL UNITS
  v_new_total := (NEW.stock_packets * NEW.units_per_packet) + NEW.stock_loose;

  -- CASE 1: INSERT (New Medicine)
  IF (TG_OP = 'INSERT') THEN
    NEW.total_quantity_added := v_new_total;
    NEW.investment_status := 'pending';
    RETURN NEW;
  END IF;

  -- CASE 2: UPDATE
  IF (TG_OP = 'UPDATE') THEN
    v_old_total := (OLD.stock_packets * OLD.units_per_packet) + OLD.stock_loose;
    
    -- If stock INCREASED (Restock), add to lifetime total and reset status
    IF v_new_total > v_old_total THEN
      v_diff := v_new_total - v_old_total;
      NEW.total_quantity_added := OLD.total_quantity_added + v_diff;
      NEW.investment_status := 'pending'; -- Reset to pending for approval
    END IF;
    
    -- If stock DECREASED (Sale/Return), do NOT change total_quantity_added
    -- and do NOT change investment_status (unless it was already pending)
    
    RETURN NEW;
  END IF;

  RETURN NEW;
END;
$$;

-- Trigger definition
DROP TRIGGER IF EXISTS track_medicine_investment ON medicines;
CREATE TRIGGER track_medicine_investment
BEFORE INSERT OR UPDATE ON medicines
FOR EACH ROW
EXECUTE FUNCTION handle_medicine_investment();
