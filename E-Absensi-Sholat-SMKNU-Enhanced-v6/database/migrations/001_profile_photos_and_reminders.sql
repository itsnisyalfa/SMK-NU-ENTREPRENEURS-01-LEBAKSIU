-- Additive migration for profile photos and reminder preferences.
alter table public.profiles
  add column if not exists avatar_url text,
  add column if not exists reminder_enabled boolean not null default true,
  add column if not exists reminder_minutes integer not null default 5;
alter table public.profiles drop constraint if exists profiles_reminder_minutes_check;
alter table public.profiles add constraint profiles_reminder_minutes_check check (reminder_minutes in (5, 10));
insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values ('profile-photos', 'profile-photos', true, 5242880, array['image/jpeg','image/png','image/webp'])
on conflict (id) do update set public=excluded.public,file_size_limit=excluded.file_size_limit,allowed_mime_types=excluded.allowed_mime_types;
do $$ begin
 if not exists(select 1 from pg_policies where schemaname='storage' and tablename='objects' and policyname='Users can view profile photos') then
  create policy "Users can view profile photos" on storage.objects for select to authenticated using(bucket_id='profile-photos' and (storage.foldername(name))[1]=auth.uid()::text);
 end if;
 if not exists(select 1 from pg_policies where schemaname='storage' and tablename='objects' and policyname='Users can upload own profile photos') then
  create policy "Users can upload own profile photos" on storage.objects for insert to authenticated with check(bucket_id='profile-photos' and (storage.foldername(name))[1]=auth.uid()::text);
 end if;
 if not exists(select 1 from pg_policies where schemaname='storage' and tablename='objects' and policyname='Users can update own profile photos') then
  create policy "Users can update own profile photos" on storage.objects for update to authenticated using(bucket_id='profile-photos' and (storage.foldername(name))[1]=auth.uid()::text) with check(bucket_id='profile-photos' and (storage.foldername(name))[1]=auth.uid()::text);
 end if;
 if not exists(select 1 from pg_policies where schemaname='storage' and tablename='objects' and policyname='Users can delete own profile photos') then
  create policy "Users can delete own profile photos" on storage.objects for delete to authenticated using(bucket_id='profile-photos' and (storage.foldername(name))[1]=auth.uid()::text);
 end if;
end $$;
-- Limit authenticated profile edits to the three new self-service columns.
revoke update on table public.profiles from authenticated;
grant update (avatar_url, reminder_enabled, reminder_minutes) on table public.profiles to authenticated;
do $$ begin
 if not exists(select 1 from pg_policies where schemaname='public' and tablename='profiles' and policyname='Users can update own profile') then
  create policy "Users can update own profile" on public.profiles for update to authenticated using(id=auth.uid()) with check(id=auth.uid());
 end if;
end $$;
