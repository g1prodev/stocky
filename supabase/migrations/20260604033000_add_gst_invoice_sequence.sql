-- Add new columns for GST sequence
ALTER TABLE public.profiles
ADD COLUMN IF NOT EXISTS gst_invoice_sequence_date DATE,
ADD COLUMN IF NOT EXISTS gst_invoice_sequence_val INTEGER DEFAULT 1;

-- Drop the old functions to avoid ambiguity
DROP FUNCTION IF EXISTS public.get_next_invoice_sequence(date_input date);
DROP FUNCTION IF EXISTS public.get_next_invoice_sequence(date_input text);
DROP FUNCTION IF EXISTS public.get_next_invoice_sequence(date_input date, p_is_gst boolean);

-- Recreate the function to handle both GST and non-GST sequences
CREATE OR REPLACE FUNCTION public.get_next_invoice_sequence(date_input date, p_is_gst boolean DEFAULT false)
RETURNS integer
LANGUAGE plpgsql
SECURITY DEFINER
AS $$
DECLARE
  v_next_val integer;
  v_user_id uuid;
BEGIN
  v_user_id := auth.uid();
  
  IF v_user_id IS NULL THEN
    RAISE EXCEPTION 'Not authenticated';
  END IF;

  IF p_is_gst THEN
    UPDATE public.profiles
    SET 
      gst_invoice_sequence_val = CASE 
        WHEN gst_invoice_sequence_date = date_input THEN COALESCE(gst_invoice_sequence_val, 0) + 1
        ELSE 1
      END,
      gst_invoice_sequence_date = date_input
    WHERE id = v_user_id
    RETURNING gst_invoice_sequence_val INTO v_next_val;
  ELSE
    UPDATE public.profiles
    SET 
      invoice_sequence_val = CASE 
        WHEN invoice_sequence_date = date_input THEN COALESCE(invoice_sequence_val, 0) + 1
        ELSE 1
      END,
      invoice_sequence_date = date_input
    WHERE id = v_user_id
    RETURNING invoice_sequence_val INTO v_next_val;
  END IF;

  IF v_next_val IS NULL THEN
     RETURN 1;
  END IF;

  RETURN v_next_val;
END;
$$;
