-- =====================================================
-- TEMPORARY: Disable RLS on both tables to test
-- RUN THIS IN SUPABASE SQL EDITOR
-- =====================================================

-- Disable RLS on both
ALTER TABLE returns DISABLE ROW LEVEL SECURITY;
ALTER TABLE medicines DISABLE ROW LEVEL SECURITY;

-- Now try the return in your app
-- If it works, we know we need to fix how SECURITY DEFINER interacts with RLS
