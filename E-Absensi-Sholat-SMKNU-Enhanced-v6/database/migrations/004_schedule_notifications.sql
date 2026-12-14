-- Notifikasi dalam aplikasi untuk jadwal absensi yang dibuat guru/admin.
-- Jalankan sekali melalui Supabase SQL Editor.
create table if not exists public.notifications (
    id uuid primary key default gen_random_uuid(),
    recipient_id uuid not null references public.profiles(id) on delete cascade,
    created_by uuid references public.profiles(id) on delete set null,
    title text not null,
    message text not null,
    type text not null default 'info'
        check (type in ('info', 'prayer', 'success', 'warning')),
    is_read boolean not null default false,
    created_at timestamptz not null default now()
);

create index if not exists notifications_recipient_unread_idx
    on public.notifications(recipient_id, is_read, created_at desc);

alter table public.notifications enable row level security;

drop policy if exists "Users can read own notifications" on public.notifications;
create policy "Users can read own notifications"
    on public.notifications for select to authenticated
    using (recipient_id = auth.uid());

drop policy if exists "Users can mark own notifications read" on public.notifications;
create policy "Users can mark own notifications read"
    on public.notifications for update to authenticated
    using (recipient_id = auth.uid())
    with check (recipient_id = auth.uid());

grant select, update on public.notifications to authenticated;
-- Insert hanya dilakukan dari Edge Function menggunakan service-role key.
