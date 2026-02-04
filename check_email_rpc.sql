-- =====================================================
-- CHECK EMAIL EXISTS RPC
-- Allows frontend to check if an email is registered
-- =====================================================

create or replace function public.check_email_exists(email_input text)
returns boolean
language plpgsql
security definer -- Security Definer means this runs with the privileges of the creator (usually postgres/admin), allowing it to read auth.users
set search_path = public -- Secure search path
as $$
begin
  return exists (
    select 1 
    from auth.users 
    where email = email_input
  );
end;
$$;

-- Grant access to public (anon) so unauthenticated users can check (required for forgot password)
grant execute on function public.check_email_exists(text) to anon;
grant execute on function public.check_email_exists(text) to authenticated;
grant execute on function public.check_email_exists(text) to service_role;
