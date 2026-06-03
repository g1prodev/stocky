-- Add a policy to allow admins to update profiles (needed for changing status/roles)
CREATE POLICY "Admins can update all profiles"
    ON public.profiles
    FOR UPDATE
    USING ( public.is_admin() );
