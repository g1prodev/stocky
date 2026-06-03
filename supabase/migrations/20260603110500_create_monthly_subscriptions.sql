-- Drop the old subscriptions table if it exists
DROP TABLE IF EXISTS public.subscriptions;

-- Remove the column from user_status
ALTER TABLE public.user_status
DROP COLUMN IF EXISTS subscription_valid_until;

-- Create monthly subscription payments table
CREATE TABLE IF NOT EXISTS public.subscription_payments (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    shop_id UUID NOT NULL REFERENCES public.profiles(id) ON DELETE CASCADE,
    billing_month INTEGER NOT NULL CHECK (billing_month >= 1 AND billing_month <= 12),
    billing_year INTEGER NOT NULL,
    amount NUMERIC NOT NULL,
    payment_mode TEXT NOT NULL,
    reference_id TEXT,
    notes TEXT,
    recorded_by UUID NOT NULL REFERENCES auth.users(id),
    created_at TIMESTAMP WITH TIME ZONE DEFAULT timezone('utc'::text, now()),
    UNIQUE(shop_id, billing_month, billing_year)
);

-- Enable RLS
ALTER TABLE public.subscription_payments ENABLE ROW LEVEL SECURITY;

-- Allow users to read their own payments
CREATE POLICY "Users can view their own payments"
    ON public.subscription_payments
    FOR SELECT
    USING (shop_id = auth.uid());

-- Allow admins to read all payments
CREATE POLICY "Admins can view all payments"
    ON public.subscription_payments
    FOR SELECT
    USING ( public.is_admin() );

-- Allow admins to insert payments
CREATE POLICY "Admins can insert payments"
    ON public.subscription_payments
    FOR INSERT
    WITH CHECK ( public.is_admin() );
