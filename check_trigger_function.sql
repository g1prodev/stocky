-- =====================================================
-- CHECK THE ACTUAL DEPLOYED TRIGGER FUNCTION
-- RUN THIS IN SUPABASE SQL EDITOR
-- =====================================================

-- View the actual source code of the deployed function
SELECT prosrc 
FROM pg_proc 
WHERE proname = 'handle_medicine_investment';
