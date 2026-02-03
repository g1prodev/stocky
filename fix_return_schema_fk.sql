-- =====================================================
-- FINAL FIX: Add medicine_id FK + Update Function
-- RUN THIS IN SUPABASE SQL EDITOR
-- =====================================================

-- 1. Add medicine_id column with FK to returns table
ALTER TABLE returns 
ADD COLUMN IF NOT EXISTS medicine_id bigint REFERENCES medicines(id);

-- 2. Drop existing function
DROP FUNCTION IF EXISTS create_return_transaction_v3(text, text, text, text, numeric, numeric, numeric, numeric, text);

-- 3. Update Function to insert medicine_id
CREATE OR REPLACE FUNCTION create_return_transaction_v3(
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
RETURNS bigint
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_return_id bigint;
  v_current_packets numeric;
  v_current_loose numeric;
  v_purchase_price numeric;
  v_med_id bigint;
BEGIN
  v_med_id := p_medicine_id::bigint;

  -- Get medicine details
  SELECT stock_packets, stock_loose, purchase_price 
  INTO v_current_packets, v_current_loose, v_purchase_price
  FROM medicines WHERE id = v_med_id;

  IF v_current_packets IS NULL THEN
    RAISE EXCEPTION 'Medicine not found: %', p_medicine_id;
  END IF;

  IF v_current_packets < p_quantity_packets THEN
    RAISE EXCEPTION 'Insufficient packets';
  END IF;
  
  IF v_current_loose < p_quantity_loose THEN
    RAISE EXCEPTION 'Insufficient loose units';
  END IF;

  -- Insert return record with medicine_id
  INSERT INTO returns (
    user_id, 
    medicine_id,  -- NEW: Saving the foreign key
    medicine_name, 
    batch_no, 
    quantity_returned_packets, 
    quantity_returned_loose, 
    return_rate, 
    purchase_price, 
    total_refund_amount, 
    reason, 
    status, 
    financial_status, 
    return_date
  ) VALUES (
    p_user_id::uuid, 
    v_med_id,    -- NEW
    p_medicine_name, 
    p_batch_no, 
    p_quantity_packets::integer,
    p_quantity_loose::integer, 
    p_return_rate, 
    v_purchase_price,
    p_total_refund_amount, 
    p_reason, 
    'approved', 
    'pending', 
    NOW()
  ) RETURNING id INTO v_return_id;

  -- Update stock
  UPDATE medicines
  SET stock_packets = stock_packets - p_quantity_packets::integer,
      stock_loose = stock_loose - p_quantity_loose::integer
  WHERE id = v_med_id;

  RETURN v_return_id;
END;
$$;

-- 4. Grant Permissions
GRANT EXECUTE ON FUNCTION create_return_transaction_v3(text, text, text, text, numeric, numeric, numeric, numeric, text) TO authenticated;
GRANT EXECUTE ON FUNCTION create_return_transaction_v3(text, text, text, text, numeric, numeric, numeric, numeric, text) TO anon;
GRANT EXECUTE ON FUNCTION create_return_transaction_v3(text, text, text, text, numeric, numeric, numeric, numeric, text) TO service_role;
