-- =========================================
-- STEP 1: Ensure all required columns exist
-- =========================================
ALTER TABLE returns 
ADD COLUMN IF NOT EXISTS user_id uuid,
ADD COLUMN IF NOT EXISTS return_rate numeric,
ADD COLUMN IF NOT EXISTS total_refund_amount numeric,
ADD COLUMN IF NOT EXISTS status text DEFAULT 'approved',
ADD COLUMN IF NOT EXISTS return_date timestamptz DEFAULT NOW();

-- =========================================
-- STEP 2: Drop ALL old versions completely
-- =========================================
DROP FUNCTION IF EXISTS create_return_transaction_v3(text, text, text, text, numeric, numeric, numeric, numeric, text);
DROP FUNCTION IF EXISTS create_return_transaction_v2(uuid, text, text, text, numeric, numeric, numeric, numeric, text);
DROP FUNCTION IF EXISTS create_return_transaction(uuid, uuid, text, text, numeric, numeric, numeric, numeric, text);
DROP FUNCTION IF EXISTS create_return_transaction(uuid, text, text, text, numeric, numeric, numeric, numeric, text);

-- =========================================
-- STEP 3: Create the new function (V3)
-- =========================================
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
BEGIN
  -- 1. Insert into returns table
  INSERT INTO returns (
    user_id,
    medicine_name,
    batch_no,
    quantity_returned_packets,
    quantity_returned_loose,
    return_rate,
    total_refund_amount,
    reason,
    status,
    return_date
  ) VALUES (
    p_user_id::uuid,
    p_medicine_name,
    p_batch_no,
    p_quantity_packets,
    p_quantity_loose,
    p_return_rate,
    p_total_refund_amount,
    p_reason,
    'approved',
    NOW()
  ) RETURNING id INTO v_return_id;

  -- 2. Update stock in medicines table
  SELECT stock_packets, stock_loose INTO v_current_packets, v_current_loose
  FROM medicines WHERE id::text = p_medicine_id;

  IF v_current_packets IS NULL THEN
    RAISE EXCEPTION 'Medicine not found with id: %', p_medicine_id;
  END IF;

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

-- =========================================
-- STEP 4: Grant permissions (CRITICAL!)
-- =========================================
GRANT EXECUTE ON FUNCTION create_return_transaction_v3(text, text, text, text, numeric, numeric, numeric, numeric, text) TO authenticated;
GRANT EXECUTE ON FUNCTION create_return_transaction_v3(text, text, text, text, numeric, numeric, numeric, numeric, text) TO anon;
GRANT EXECUTE ON FUNCTION create_return_transaction_v3(text, text, text, text, numeric, numeric, numeric, numeric, text) TO service_role;

-- =========================================
-- STEP 5: Verify
-- =========================================
SELECT proname, proargtypes::regtype[] 
FROM pg_proc 
WHERE proname = 'create_return_transaction_v3';
