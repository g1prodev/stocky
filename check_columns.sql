-- =====================================================
-- CHECK FOR TRIGGERS ON MEDICINES TABLE
-- RUN THIS IN SUPABASE SQL EDITOR
-- =====================================================

-- Check all triggers on medicines
SELECT trigger_name, event_manipulation, action_statement
FROM information_schema.triggers
WHERE event_object_table = 'medicines';

-- Check column types
SELECT column_name, data_type, udt_name
FROM information_schema.columns
WHERE table_name = 'medicines'
ORDER BY ordinal_position;

-- Check column types for returns
SELECT column_name, data_type, udt_name
FROM information_schema.columns
WHERE table_name = 'returns'
ORDER BY ordinal_position;
