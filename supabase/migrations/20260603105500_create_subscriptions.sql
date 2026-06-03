-- Add subscription tracking to user_status
ALTER TABLE public.user_status
ADD COLUMN IF NOT EXISTS subscription_valid_until TIMESTAMP WITH TIME ZONE;

-- Create subscriptions history table
CREATE TABLE IF NOT EXISTS public.subscriptions (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    shop_id UUID NOT NULL REFERENCES public.profiles(id) ON DELETE CASCADE,
    amount NUMERIC NOT NULL,
    valid_from TIMESTAMP WITH TIME ZONE NOT NULL DEFAULT timezone('utc'::text, now()),
    valid_until TIMESTAMP WITH TIME ZONE NOT NULL,
    plan_type TEXT NOT NULL CHECK (plan_type IN ('Monthly', 'Yearly')),
    payment_mode TEXT NOT NULL,
    reference_id TEXT,
    notes TEXT,
    recorded_by UUID NOT NULL REFERENCES auth.users(id),
    created_at TIMESTAMP WITH TIME ZONE DEFAULT timezone('utc'::text, now())
);

-- Enable RLS
ALTER TABLE public.subscriptions ENABLE ROW LEVEL SECURITY;

-- Allow users to read their own subscriptions
CREATE POLICY "Users can view their own subscriptions"
    ON public.subscriptions
    FOR SELECT
    USING (shop_id = auth.uid());

-- Allow admins to read all subscriptions
CREATE POLICY "Admins can view all subscriptions"
    ON public.subscriptions
    FOR SELECT
    USING ( public.is_admin() );

-- Allow admins to insert subscriptions
CREATE POLICY "Admins can insert subscriptions"
    ON public.subscriptions
    FOR INSERT
    WITH CHECK ( public.is_admin() );
