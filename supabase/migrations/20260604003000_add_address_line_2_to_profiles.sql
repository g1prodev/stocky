-- Add address_line_2 to profiles table
ALTER TABLE profiles ADD COLUMN IF NOT EXISTS address_line_2 TEXT;
