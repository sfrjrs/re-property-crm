-- Email-change confirmation must go through the API so Auth email is updated
-- in the same flow. Direct anon/authenticated RPC calls are not allowed.

revoke execute on function public.consume_email_change(text) from public, anon, authenticated;
grant execute on function public.consume_email_change(text) to service_role;
