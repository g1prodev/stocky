-- =====================================================
-- FIX SIGN UP FLOW
-- 1. Ensure profiles table exists
-- 2. Create trigger to handle new user signup
-- =====================================================

-- 1. Create profiles table if it doesn't exist
create table if not exists public.profiles (
  id uuid references auth.users(id) on delete cascade primary key,
  shop_name text,
  owner_name text,
  phone text,
  city text,
  state text,
  dl_number text,
  expiry_threshold_days integer default 60,
  low_stock_threshold integer default 10,
  bill_footer_message text,
  created_at timestamp with time zone default timezone('utc'::text, now()) not null
);

-- Enable RLS
alter table public.profiles enable row level security;

-- Create policies (if they don't exist, this might error if they do, so we drop first to be safe or use do block)
-- For simplicity in this script, we'll just create them. If they exist, the user can ignore the error or we can drop.
-- Let's drop them to be clean.
drop policy if exists "Public profiles are viewable by everyone." on public.profiles;
drop policy if exists "Users can insert their own profile." on public.profiles;
drop policy if exists "Users can update own profile." on public.profiles;

create policy "Public profiles are viewable by everyone."
  on public.profiles for select
  using ( true );

create policy "Users can insert their own profile."
  on public.profiles for insert
  with check ( auth.uid() = id );

create policy "Users can update own profile."
  on public.profiles for update
  using ( auth.uid() = id );

-- 2. Create the Trigger Function
create or replace function public.handle_new_user()
returns trigger
language plpgsql
security definer set search_path = public
as $$
begin
  insert into public.profiles (
    id,
    shop_name,
    owner_name,
    phone,
    city,
    state
  )
  values (
    new.id,
    new.raw_user_meta_data->>'shop_name',
    new.raw_user_meta_data->>'owner_name',
    new.raw_user_meta_data->>'phone',
    new.raw_user_meta_data->>'city',
    new.raw_user_meta_data->>'state'
  );
  return new;
end;
$$;

-- 3. Create the Trigger
-- Drop first to ensure we don't have duplicates or errors
drop trigger if exists on_auth_user_created on auth.users;

create trigger on_auth_user_created
  after insert on auth.users
  for each row execute procedure public.handle_new_user();
