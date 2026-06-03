-- Create a new table to track invoice sequences per user
create table if not exists user_invoice_sequences (
  user_id uuid references auth.users(id) on delete cascade,
  date_key date,
  next_val integer,
  primary key (user_id, date_key)
);

-- Enable RLS
alter table user_invoice_sequences enable row level security;

-- Drop existing policies if they exist to make the script idempotent
drop policy if exists "Users can view their own sequences" on user_invoice_sequences;
drop policy if exists "Users can insert their own sequences" on user_invoice_sequences;
drop policy if exists "Users can update their own sequences" on user_invoice_sequences;

-- Policies for user_invoice_sequences
create policy "Users can view their own sequences" on user_invoice_sequences
  for select using (auth.uid() = user_id);

create policy "Users can insert their own sequences" on user_invoice_sequences
  for insert with check (auth.uid() = user_id);

create policy "Users can update their own sequences" on user_invoice_sequences
  for update using (auth.uid() = user_id) with check (auth.uid() = user_id);

-- Drop existing functions to resolve any ambiguity
drop function if exists get_next_invoice_sequence(date);
drop function if exists get_next_invoice_sequence(text);

-- Update the get_next_invoice_sequence function to use the new table
create or replace function get_next_invoice_sequence(date_input date)
returns integer
language plpgsql
security definer
as $$
declare
  v_next_val integer;
  v_user_id uuid;
begin
  v_user_id := auth.uid();
  
  if v_user_id is null then
    raise exception 'Not authenticated';
  end if;

  insert into user_invoice_sequences (user_id, date_key, next_val)
  values (v_user_id, date_input, 1)
  on conflict (user_id, date_key)
  do update set next_val = user_invoice_sequences.next_val + 1
  returning next_val into v_next_val;

  return v_next_val;
end;
$$;
