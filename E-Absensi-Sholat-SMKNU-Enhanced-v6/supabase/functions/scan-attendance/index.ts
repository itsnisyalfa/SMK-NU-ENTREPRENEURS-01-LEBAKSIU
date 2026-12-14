import "jsr:@supabase/functions-js/edge-runtime.d.ts";
import { withSupabase } from "npm:@supabase/server@1";

const corsHeaders = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Headers":
    "authorization, x-client-info, apikey, content-type",
  "Access-Control-Allow-Methods": "POST, OPTIONS",
};

async function sha256(value: string): Promise<string> {
  const bytes = new TextEncoder().encode(value);
  const hash = await crypto.subtle.digest("SHA-256", bytes);

  return [...new Uint8Array(hash)]
    .map((byte) => byte.toString(16).padStart(2, "0"))
    .join("");
}

function json(data: unknown, status = 200): Response {
  return new Response(JSON.stringify(data), {
    status,
    headers: { ...corsHeaders, "Content-Type": "application/json" },
  });
}

function jakartaToday(): string {
  const parts = new Intl.DateTimeFormat("en-GB", {
    timeZone: "Asia/Jakarta",
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
  }).formatToParts(new Date());

  const get = (type: string) =>
    parts.find((part) => part.type === type)?.value ?? "";

  return `${get("year")}-${get("month")}-${get("day")}`;
}

const scanHandler = withSupabase(
  { auth: "user" },
  async (req, ctx) => {
    const userId = ctx.userClaims?.id;

    if (typeof userId !== "string" || !userId) {
      return json({ error: "Silakan login terlebih dahulu." }, 401);
    }

    const admin = ctx.supabaseAdmin;

    const { data: profile, error: profileError } = await admin
      .from("profiles")
      .select("role")
      .eq("id", userId)
      .maybeSingle();

    if (profileError) {
      console.error("Student profile lookup failed");
      return json({ error: "Gagal memeriksa akun." }, 500);
    }

    if (profile?.role !== "siswa") {
      return json({ error: "Akun ini bukan akun siswa." }, 403);
    }

    let body: unknown;

    try {
      body = await req.json();
    } catch {
      return json({ error: "Body harus berupa JSON yang valid." }, 400);
    }

    if (
      body === null ||
      typeof body !== "object" ||
      Array.isArray(body)
    ) {
      return json({ error: "Format QR tidak valid." }, 400);
    }

    const token = (body as Record<string, unknown>).token;

    // Format yang dibuat create-session: UUID.UUID.
    const tokenPattern =
      /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}\.[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

    if (typeof token !== "string" || !tokenPattern.test(token)) {
      return json({ error: "QR tidak valid." }, 400);
    }

    const { data: session, error: sessionError } = await admin
      .from("attendance_sessions")
      .select(
        "id, token_hash, is_active, session_date, expires_at, prayer_name",
      )
      .eq("token_hash", await sha256(token))
      .maybeSingle();

    if (sessionError) {
      console.error("Attendance session lookup failed");
      return json({ error: "Gagal memeriksa QR." }, 500);
    }

    if (!session) {
      return json({ error: "QR tidak dikenali." }, 404);
    }

    const expiresAt = new Date(session.expires_at).getTime();

    if (
      session.is_active !== true ||
      session.session_date !== jakartaToday() ||
      !Number.isFinite(expiresAt) ||
      expiresAt <= Date.now()
    ) {
      return json(
        { error: "Sesi QR sudah ditutup atau kedaluwarsa." },
        410,
      );
    }

    const { data: attendanceRow, error: attendanceError } = await admin
      .from("attendance")
      .insert({
        student_id: userId,
        session_id: session.id,
        attendance_date: session.session_date,
        prayer_name: session.prayer_name,
        status: "Hadir",
      })
      .select("id")
      .single();

    if (attendanceError?.code === "23505") {
      const { data: existingAttendance } = await admin.from("attendance").select("id").eq("student_id", userId).eq("session_id", session.id).maybeSingle();
      if (existingAttendance?.id) {
        const { data: existingEvidence } = await admin.from("attendance_evidence").select("id").eq("attendance_id", existingAttendance.id).maybeSingle();
        if (!existingEvidence) return json({api_version:2,attendance_id:existingAttendance.id,message:`Absensi sholat ${session.prayer_name} sudah tercatat. Silakan lanjutkan mengirim foto pendukung.`});
      }
      return json({error:"Kamu sudah melakukan absensi dan mengirim bukti untuk sesi sholat ini."},409);
    }

    if (attendanceError) {
      console.error("Attendance insert failed");
      return json({ error: "Gagal mencatat absensi." }, 500);
    }

    return json({api_version:2,attendance_id:attendanceRow.id,message:`Alhamdulillah, absensi sholat ${session.prayer_name} berhasil dicatat. Silakan lampirkan foto pendukung.`});
  },
);

Deno.serve(async (req: Request) => {
  if (req.method === "OPTIONS") {
    return new Response("ok", { headers: corsHeaders });
  }

  if (req.method !== "POST") {
    return json({ error: "Metode tidak diizinkan." }, 405);
  }

  try {
    const response = await scanHandler(req);

    // Tambahkan CORS juga ke respons auth error dari withSupabase.
    const headers = new Headers(response.headers);
    for (const [key, value] of Object.entries(corsHeaders)) {
      headers.set(key, value);
    }

    return new Response(response.body, {
      status: response.status,
      statusText: response.statusText,
      headers,
    });
  } catch (error) {
    console.error(
      "scan-attendance failed:",
      error instanceof Error ? error.message : "Unknown error",
    );

    return json({ error: "Terjadi kesalahan server." }, 500);
  }
});