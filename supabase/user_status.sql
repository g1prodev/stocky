-- Create user_status table
CREATE TABLE IF NOT EXISTS public.user_status (
    user_id UUID PRIMARY KEY REFERENCES auth.users(id) ON DELETE CASCADE,
    status TEXT DEFAULT 'pending' CHECK (status IN ('pending', 'verified', 'paused')),
    is_admin BOOLEAN DEFAULT FALSE,
    created_at TIMESTAMP WITH TIME ZONE DEFAULT timezone('utc'::text, now()),
    updated_at TIMESTAMP WITH TIME ZONE DEFAULT timezone('utc'::text, now())
);

-- Enable RLS
ALTER TABLE public.user_status ENABLE ROW LEVEL SECURITY;

-- Allow users to read their own status
CREATE POLICY "Users can view their own status"
    ON public.user_status
    FOR SELECT
    USING (auth.uid() = user_id);

-- Create a secure function that bypasses RLS to check if a user is an admin
CREATE OR REPLACE FUNCTION public.is_admin()
RETURNS BOOLEAN AS $$
  SELECT EXISTS (
    SELECT 1 FROM public.user_status
    WHERE user_id = auth.uid() AND is_admin = TRUE
  );
$$ LANGUAGE sql SECURITY DEFINER SET search_path = public;

-- Allow admins to read all statuses
CREATE POLICY "Admins can view all statuses"
    ON public.user_status
    FOR SELECT
    USING ( public.is_admin() );

-- Allow admins to update all statuses
CREATE POLICY "Admins can update all statuses"
    ON public.user_status
    FOR UPDATE
    USING ( public.is_admin() );

-- Trigger function to add a row to user_status when a new user signs up
CREATE OR REPLACE FUNCTION public.handle_new_user_status()
RETURNS TRIGGER AS $$
BEGIN
    INSERT INTO public.user_status (user_id, status, is_admin)
    VALUES (new.id, 'pending', FALSE);
    RETURN new;
END;
$$ LANGUAGE plpgsql SECURITY DEFINER;

-- Trigger on auth.users
DROP TRIGGER IF EXISTS on_auth_user_created_status ON auth.users;
CREATE TRIGGER on_auth_user_created_status
    AFTER INSERT ON auth.users
    FOR EACH ROW EXECUTE FUNCTION public.handle_new_user_status();

-- Insert existing users into user_status with 'verified' status so current users don't get locked out
INSERT INTO public.user_status (user_id, status, is_admin)
SELECT id, 'verified', FALSE
FROM auth.users
ON CONFLICT (user_id) DO NOTHING;

-- NOTE: You will need to manually set one user to is_admin = true via the Supabase dashboard
-- Example:
-- UPDATE public.user_status SET is_admin = true, status = 'verified' WHERE user_id = 'your-user-id';
