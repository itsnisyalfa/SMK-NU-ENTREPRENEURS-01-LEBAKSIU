-- Jalankan di Supabase SQL Editor setelah backup dan verifikasi nama tabel.
alter table public.profiles
  add column if not exists about_me text,
  add column if not exists phone text,
  add column if not exists address text,
  add column if not exists nip_nuptk text,
  add column if not exists position text;

-- Daftar kelas awal; aman dijalankan berulang kali.
insert into public.classes (name)
select v.name
from (values
 ('X AKL 1'), ('X AKL 2'), ('X TKJ 1'), ('X TKJ 2'), ('X BDP'),
 ('XI AKL 1'), ('XI AKL 2'), ('XI TKJ 1'), ('XI TKJ 2'), ('XI BDP'),
 ('XII AKL 1'), ('XII AKL 2'), ('XII TKJ 1'), ('XII TKJ 2'), ('XII BDP')
) as v(name)
where not exists (
  select 1 from public.classes c where lower(c.name) = lower(v.name)
);

-- Catatan: jika public.classes belum memiliki UNIQUE(name), buat constraint berikut
-- setelah memastikan tidak ada nama kelas duplikat:
-- alter table public.classes add constraint classes_name_key unique (name);
