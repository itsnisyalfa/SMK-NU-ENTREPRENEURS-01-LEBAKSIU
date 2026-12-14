-- Lampiran foto pendukung setelah QR absensi tervalidasi. Tidak mengubah data lama.
create table if not exists public.attendance_evidence (
 id uuid primary key default gen_random_uuid(),
 attendance_id uuid not null unique references public.attendance(id) on delete cascade,
 student_id uuid not null references public.profiles(id) on delete cascade,
 storage_path text not null unique,
 latitude double precision, longitude double precision, region text,
 created_at timestamptz not null default now(),
 constraint attendance_evidence_latitude_range check(latitude is null or latitude between -90 and 90),
 constraint attendance_evidence_longitude_range check(longitude is null or longitude between -180 and 180)
);
create index if not exists attendance_evidence_student_id_idx on public.attendance_evidence(student_id);
alter table public.attendance_evidence enable row level security;
drop policy if exists "students insert own attendance evidence" on public.attendance_evidence;
create policy "students insert own attendance evidence" on public.attendance_evidence for insert to authenticated with check(student_id=auth.uid() and exists(select 1 from public.attendance a where a.id=attendance_id and a.student_id=auth.uid()));
drop policy if exists "students and admins read attendance evidence" on public.attendance_evidence;
create policy "students and admins read attendance evidence" on public.attendance_evidence for select to authenticated using(student_id=auth.uid() or exists(select 1 from public.profiles p where p.id=auth.uid() and p.role='admin'));
insert into storage.buckets(id,name,public,file_size_limit,allowed_mime_types) values('attendance-evidence','attendance-evidence',false,5242880,array['image/jpeg','image/png','image/webp']) on conflict(id) do update set public=false,file_size_limit=5242880,allowed_mime_types=array['image/jpeg','image/png','image/webp'];
drop policy if exists "students upload own evidence files" on storage.objects;
create policy "students upload own evidence files" on storage.objects for insert to authenticated with check(bucket_id='attendance-evidence' and (storage.foldername(name))[1]=auth.uid()::text);
drop policy if exists "students and admins read evidence files" on storage.objects;
create policy "students and admins read evidence files" on storage.objects for select to authenticated using(bucket_id='attendance-evidence' and ((storage.foldername(name))[1]=auth.uid()::text or exists(select 1 from public.profiles p where p.id=auth.uid() and p.role='admin')));
drop policy if exists "students delete own evidence files" on storage.objects;
create policy "students delete own evidence files" on storage.objects for delete to authenticated using(bucket_id='attendance-evidence' and (storage.foldername(name))[1]=auth.uid()::text);
