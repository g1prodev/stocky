-- Add auto_generate_gst_bill to profiles
ALTER TABLE public.profiles ADD COLUMN IF NOT EXISTS auto_generate_gst_bill BOOLEAN DEFAULT false;
