-- Add a policy to allow admins to select all profiles
CREATE POLICY "Admins can view all profiles"
    ON public.profiles
    FOR SELECT
    USING ( public.is_admin() );
