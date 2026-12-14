import { createClient } from "npm:@supabase/supabase-js@2";

const corsHeaders = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Headers": "authorization, x-client-info, apikey, content-type",
  "Access-Control-Allow-Methods": "POST, OPTIONS",
};
const json = (data: unknown, status = 200) =>
  new Response(JSON.stringify(data), { status, headers: { ...corsHeaders, "Content-Type": "application/json" } });

Deno.serve(async (req) => {
  if (req.method === "OPTIONS") return new Response("ok", { headers: corsHeaders });
  if (req.method !== "POST") return json({ error: "Metode tidak diizinkan." }, 405);
  try {
    const url = Deno.env.get("SUPABASE_URL");
    const anon = Deno.env.get("SUPABASE_ANON_KEY");
    const service = Deno.env.get("SUPABASE_SERVICE_ROLE_KEY");
    const auth = req.headers.get("Authorization") || "";
    if (!url || !anon || !service || !/^Bearer\s+\S+/i.test(auth)) return json({ error: "Unauthorized" }, 401);
    const caller = createClient(url, anon, { global: { headers: { Authorization: auth } }, auth: { persistSession: false, autoRefreshToken: false } });
    const { data: { user }, error: authError } = await caller.auth.getUser();
    if (authError || !user) return json({ error: "Unauthorized" }, 401);
    const admin = createClient(url, service, { auth: { persistSession: false, autoRefreshToken: false } });
    const { data: actor } = await admin.from("profiles").select("role").eq("id", user.id).single();
    if (actor?.role !== "admin") return json({ error: "Akses ditolak." }, 403);
    const body = await req.json().catch(() => ({}));
    const target = typeof body.user_id === "string" ? body.user_id : "";
    if (!target || target === user.id) return json({ error: "ID siswa tidak valid." }, 400);
    const { data: student } = await admin.from("profiles").select("id,role").eq("id", target).single();
    if (!student || student.role !== "siswa") return json({ error: "Akun siswa tidak ditemukan." }, 404);
    const { error } = await admin.auth.admin.deleteUser(target);
    if (error) {
      console.error("Student deletion failed:", error.message);
      return json({ error: "Akun tidak dapat dihapus. Periksa relasi data absensi dan kebijakan retensi." }, 409);
    }
    return json({ message: "Akun siswa dihapus." });
  } catch (error) {
    console.error("delete-user failed:", error instanceof Error ? error.message : "unknown");
    return json({ error: "Terjadi kesalahan server." }, 500);
  }
});
