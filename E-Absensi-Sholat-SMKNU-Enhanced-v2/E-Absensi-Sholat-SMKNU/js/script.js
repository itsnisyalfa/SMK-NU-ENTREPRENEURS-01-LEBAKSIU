const supabase = window.supabase.createClient(
  window.SUPABASE_URL,
  window.SUPABASE_ANON_KEY
);

console.log("E-Absensi berhasil terhubung dengan Supabase!");

window.db = supabase;
