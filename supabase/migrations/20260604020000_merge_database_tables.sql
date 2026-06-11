-- 1. Add new columns to profiles table safely
ALTER TABLE public.profiles 
ADD COLUMN IF NOT EXISTS status TEXT DEFAULT 'pending' CHECK (status IN ('pending', 'verified', 'paused')),
ADD COLUMN IF NOT EXISTS is_admin BOOLEAN DEFAULT FALSE,
ADD COLUMN IF NOT EXISTS invoice_sequence_date DATE,
ADD COLUMN IF NOT EXISTS invoice_sequence_val INTEGER DEFAULT 1;

-- 2. Migrate data from user_status to profiles without losing data (safe if table doesn't exist)
DO $$ 
BEGIN
  UPDATE public.profiles p
  SET status = COALESCE(s.status, 'pending'),
      is_admin = COALESCE(s.is_admin, FALSE)
  FROM public.user_status s
  WHERE p.id = s.user_id;
EXCEPTION WHEN undefined_table THEN
  -- Table doesn't exist, ignore
END $$;

-- 3. Migrate the latest invoice sequence data from user_invoice_sequences to profiles
-- We pick the most recent date_key for each user (safe if table doesn't exist)
DO $$ 
BEGIN
  WITH LatestSequences AS (
    SELECT user_id, date_key, next_val,
           ROW_NUMBER() OVER(PARTITION BY user_id ORDER BY date_key DESC) as rn
    FROM public.user_invoice_sequences
  )
  UPDATE public.profiles p
  SET invoice_sequence_date = ls.date_key::date,
      invoice_sequence_val = ls.next_val
  FROM LatestSequences ls
  WHERE p.id = ls.user_id AND ls.rn = 1;
EXCEPTION WHEN undefined_table THEN
  -- Table doesn't exist, ignore
END $$;

-- 4. Create trigger to protect status and is_admin from non-admin updates
CREATE OR REPLACE FUNCTION public.check_profile_privilege_updates()
RETURNS TRIGGER AS $$
BEGIN
  -- Check if there is any change in the protected columns
  IF (OLD.is_admin IS DISTINCT FROM NEW.is_admin OR OLD.status IS DISTINCT FROM NEW.status) THEN
    -- Allow if it's a superuser/service role, or if the current user is an admin
    IF NOT EXISTS (
      SELECT 1 FROM public.profiles 
      WHERE id = auth.uid() AND is_admin = TRUE
    ) THEN
      RAISE EXCEPTION 'Only administrators can modify user status or admin privileges.';
    END IF;
  END IF;
  RETURN NEW;
END;
$$ LANGUAGE plpgsql SECURITY DEFINER;

DROP TRIGGER IF EXISTS trg_protect_profile_privileges ON public.profiles;
CREATE TRIGGER trg_protect_profile_privileges
  BEFORE UPDATE ON public.profiles
  FOR EACH ROW EXECUTE FUNCTION public.check_profile_privilege_updates();

-- 5. Create or replace the sequence generator function to use the profiles table
CREATE OR REPLACE FUNCTION public.get_next_invoice_sequence(date_input date)
RETURNS integer
LANGUAGE plpgsql
SECURITY DEFINER
AS $$
DECLARE
  v_next_val integer;
  v_user_id uuid;
BEGIN
  v_user_id := auth.uid();
  
  IF v_user_id IS NULL THEN
    RAISE EXCEPTION 'Not authenticated';
  END IF;

  UPDATE public.profiles
  SET 
    invoice_sequence_val = CASE 
      WHEN invoice_sequence_date = date_input THEN invoice_sequence_val + 1
      ELSE 1
    END,
    invoice_sequence_date = date_input
  WHERE id = v_user_id
  RETURNING invoice_sequence_val INTO v_next_val;

  IF v_next_val IS NULL THEN
     -- Fallback if profile doesn't exist (though it should)
     RETURN 1;
  END IF;

  RETURN v_next_val;
END;
$$;

-- 6. Cleanup old triggers and tables
DROP TRIGGER IF EXISTS on_auth_user_created_status ON auth.users;
DROP FUNCTION IF EXISTS public.handle_new_user_status();

-- Drop the tables. Use CASCADE in case there are dependencies, but it's generally safe here.
DROP TABLE IF EXISTS public.user_status CASCADE;
DROP TABLE IF EXISTS public.user_invoice_sequences CASCADE;
