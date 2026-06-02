-- 1. Drop the old recursive policies
DROP POLICY IF EXISTS "Admins can view all statuses" ON public.user_status;
DROP POLICY IF EXISTS "Admins can update all statuses" ON public.user_status;

-- 2. Create a secure function that bypasses RLS to check if a user is an admin
CREATE OR REPLACE FUNCTION public.is_admin()
RETURNS BOOLEAN AS $$
  SELECT EXISTS (
    SELECT 1 FROM public.user_status
    WHERE user_id = auth.uid() AND is_admin = TRUE
  );
$$ LANGUAGE sql SECURITY DEFINER SET search_path = public;

-- 3. Re-create the policies using the new function to prevent recursion
CREATE POLICY "Admins can view all statuses"
    ON public.user_status
    FOR SELECT
    USING ( public.is_admin() );

CREATE POLICY "Admins can update all statuses"
    ON public.user_status
    FOR UPDATE
    USING ( public.is_admin() );
