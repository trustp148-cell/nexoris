-- Tighten access to account-scoped workspace tables and allow users to delete their own workspace/profile.
revoke all on table public.user_workspaces, public.user_private_profiles from anon, public;
grant select, insert, update, delete on table public.user_workspaces, public.user_private_profiles to authenticated;

drop policy if exists "Users can delete their own workspace" on public.user_workspaces;
create policy "Users can delete their own workspace"
  on public.user_workspaces for delete to authenticated
  using ((select auth.uid()) = user_id);

drop policy if exists "Users can delete their own private profile" on public.user_private_profiles;
create policy "Users can delete their own private profile"
  on public.user_private_profiles for delete to authenticated
  using ((select auth.uid()) = user_id);
