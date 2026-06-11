-- Drop the old 15-argument version of create_bill_transaction to resolve ambiguity
DROP FUNCTION IF EXISTS public.create_bill_transaction(
  text, text, text, numeric, numeric, text, jsonb, text, text, numeric, text, boolean, text, text, text
);
