-- Students may submit opportunities, but only as unverified drafts.
-- The 0004 "for all" policy let an owner insert or update their own row with
-- status = 'published' / verified = true, bypassing moderation. Replace it with
-- per-command policies that keep user-owned rows in draft. Moderators publish
-- through the service role (dashboard / admin tooling), which bypasses RLS.

drop policy if exists "Users can manage their own opportunity drafts" on public.opportunities;

create policy "Users can read their own opportunity submissions"
  on public.opportunities for select to authenticated
  using ((select auth.uid()) = created_by);

create policy "Users can submit opportunity drafts"
  on public.opportunities for insert to authenticated
  with check ((select auth.uid()) = created_by and status = 'draft' and verified = false);

create policy "Users can edit their own opportunity drafts"
  on public.opportunities for update to authenticated
  using ((select auth.uid()) = created_by and status = 'draft')
  with check ((select auth.uid()) = created_by and status = 'draft' and verified = false);

create policy "Users can delete their own opportunity drafts"
  on public.opportunities for delete to authenticated
  using ((select auth.uid()) = created_by and status = 'draft');
