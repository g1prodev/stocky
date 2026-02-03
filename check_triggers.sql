-- =====================================================
-- DIAGNOSTIC: Check for triggers and RLS on returns table
-- RUN THIS IN SUPABASE SQL EDITOR
-- =====================================================

-- Check triggers on returns table
SELECT trigger_name, event_manipulation, action_statement
FROM information_schema.triggers
WHERE event_object_table = 'returns';

-- Check RLS policies on returns table
SELECT policyname, cmd, qual, with_check
FROM pg_policies
WHERE tablename = 'returns';

-- Check if RLS is enabled
SELECT relname, relrowsecurity
FROM pg_class
WHERE relname = 'returns';
