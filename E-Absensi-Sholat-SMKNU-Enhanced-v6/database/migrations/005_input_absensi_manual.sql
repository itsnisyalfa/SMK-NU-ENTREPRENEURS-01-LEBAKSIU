-- Input absensi manual oleh guru/admin. Jalankan sekali di Supabase SQL Editor.
alter table public.attendance alter column session_id drop not null;

create or replace function public.input_absensi_manual(
  p_student uuid, p_date date, p_prayer text, p_status text
) returns void
language plpgsql security definer set search_path = public
as $$
begin
  if not exists (select 1 from profiles where id = auth.uid() and role = 'admin') then
    raise exception 'Hanya guru/admin yang boleh mengisi absensi manual';
  end if;
  if p_status not in ('Hadir','Izin','Sakit','Alpha') then
    raise exception 'Status tidak dikenal';
  end if;
  update attendance set status = p_status
   where student_id = p_student and attendance_date = p_date and prayer_name = p_prayer;
  if not found then
    insert into attendance (student_id, attendance_date, prayer_name, status)
    values (p_student, p_date, p_prayer, p_status);
  end if;
end $$;

revoke all on function public.input_absensi_manual(uuid,date,text,text) from public, anon;
grant execute on function public.input_absensi_manual(uuid,date,text,text) to authenticated;
