-- 0013: helpdesk tickets that work on BOTH role models.
--
-- Why: production was not built from 0001. Its public.user_roles has
-- (user_id, role text, created_at) and there is no public.roles table, so
-- 0006 fails with: relation "public.roles" does not exist.
-- This migration is safe to run on production and on a database built from
-- 0001-0012. It only creates what is missing and replaces its own policies.

-- 1. Staff check that understands either role model.
create or replace function public.is_support_staff()
returns boolean
language plpgsql
stable
security definer
set search_path = public
as $fn$
declare
  result boolean := false;
begin
  if auth.uid() is null then
    return false;
  end if;

  if to_regclass('public.roles') is not null
     and exists (select 1 from information_schema.columns
                 where table_schema = 'public' and table_name = 'user_roles' and column_name = 'role_id') then
    execute $q$
      select exists (
        select 1 from public.user_roles ur
        join public.roles r on r.id = ur.role_id
        where ur.user_id = auth.uid() and r.name in ('moderator','super_admin')
      )$q$ into result;
  elsif exists (select 1 from information_schema.columns
                where table_schema = 'public' and table_name = 'user_roles' and column_name = 'role') then
    execute $q$
      select exists (
        select 1 from public.user_roles ur
        where ur.user_id = auth.uid() and ur.role::text in ('moderator','super_admin','admin')
      )$q$ into result;
  end if;

  return coalesce(result, false);
end;
$fn$;

revoke all on function public.is_support_staff() from public;
grant execute on function public.is_support_staff() to authenticated;

-- 2. The helpdesk ticket table (same shape as 0006).
create table if not exists public.helpdesk_tickets (
  id uuid primary key default gen_random_uuid(),
  ticket_code text unique not null,
  requester_id uuid not null references auth.users(id) on delete cascade,
  category text not null default 'general',
  subject text not null,
  description text not null,
  priority text not null default 'normal' check (priority in ('low','normal','high','urgent')),
  status text not null default 'open' check (status in ('open','in_progress','resolved','closed')),
  assigned_to uuid references auth.users(id) on delete set null,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
alter table public.helpdesk_tickets enable row level security;

create index if not exists helpdesk_tickets_requester_idx on public.helpdesk_tickets(requester_id, created_at desc);
create index if not exists helpdesk_tickets_status_idx on public.helpdesk_tickets(status, created_at desc);

-- 3. Policies (dropped first so the migration can be re-run).
drop policy if exists "Users read own helpdesk tickets" on public.helpdesk_tickets;
create policy "Users read own helpdesk tickets"
on public.helpdesk_tickets for select to authenticated
using ((select auth.uid()) = requester_id);

drop policy if exists "Users create own helpdesk tickets" on public.helpdesk_tickets;
create policy "Users create own helpdesk tickets"
on public.helpdesk_tickets for insert to authenticated
with check ((select auth.uid()) = requester_id and status = 'open' and assigned_to is null);

drop policy if exists "Support staff read helpdesk tickets" on public.helpdesk_tickets;
create policy "Support staff read helpdesk tickets"
on public.helpdesk_tickets for select to authenticated
using ((select public.is_support_staff()));

drop policy if exists "Support staff update helpdesk tickets" on public.helpdesk_tickets;
create policy "Support staff update helpdesk tickets"
on public.helpdesk_tickets for update to authenticated
using ((select public.is_support_staff()))
with check ((select public.is_support_staff()));

-- 4. Table privileges. RLS above decides which rows; anon gets nothing.
revoke all on public.helpdesk_tickets from anon;
grant select, insert, update on public.helpdesk_tickets to authenticated;
