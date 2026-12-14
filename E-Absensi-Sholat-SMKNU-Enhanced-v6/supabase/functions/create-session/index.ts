import { createClient } from "npm:@supabase/supabase-js@2";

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

function isRealDate(value: string): boolean {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(value)) return false;

  const parsed = new Date(`${value}T00:00:00.000Z`);
  return !Number.isNaN(parsed.getTime()) &&
    parsed.toISOString().slice(0, 10) === value;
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

function jakartaTime(): string {
  return new Intl.DateTimeFormat("en-GB", {
    timeZone: "Asia/Jakarta",
    hour: "2-digit",
    minute: "2-digit",
    hourCycle: "h23",
  }).format(new Date());
}

function validSchoolTime(value: unknown): string | null {
  const time = String(value ?? "").slice(0, 5);
  return /^(?:[01]\d|2[0-3]):[0-5]\d$/.test(time) ? time : null;
}

Deno.serve(async (req: Request) => {
  if (req.method === "OPTIONS") {
    return new Response("ok", { headers: corsHeaders });
  }

  if (req.method !== "POST") {
    return json({ error: "Metode tidak diizinkan." }, 405);
  }

  try {
    const supabaseUrl = Deno.env.get("SUPABASE_URL");
    const anonKey = Deno.env.get("SUPABASE_ANON_KEY");
    const serviceRoleKey = Deno.env.get("SUPABASE_SERVICE_ROLE_KEY");

    if (!supabaseUrl || !anonKey || !serviceRoleKey) {
      console.error("Required Supabase environment variable is missing");
      return json({ error: "Konfigurasi server belum lengkap." }, 500);
    }

    // Pastikan permintaan berasal dari pengguna yang sudah login.
    const authHeader = req.headers.get("Authorization") ?? "";
    const bearerMatch = authHeader.match(/^Bearer\s+(.+)$/i);

    if (!bearerMatch) {
      return json({ error: "Silakan login terlebih dahulu." }, 401);
    }

    const accessToken = bearerMatch[1];

    const userClient = createClient(supabaseUrl, anonKey, {
      auth: {
        autoRefreshToken: false,
        persistSession: false,
      },
      global: {
        headers: { Authorization: authHeader },
      },
    });

    const {
      data: { user },
      error: authError,
    } = await userClient.auth.getUser(accessToken);

    if (authError || !user) {
      return json({ error: "Sesi login tidak valid. Silakan login ulang." }, 401);
    }

    // Service role hanya digunakan di server untuk membaca profil dan menyimpan sesi.
    const admin = createClient(supabaseUrl, serviceRoleKey, {
      auth: {
        autoRefreshToken: false,
        persistSession: false,
      },
    });

    const { data: profile, error: profileError } = await admin
      .from("profiles")
      .select("role")
      .eq("id", user.id)
      .maybeSingle();

    if (profileError) {
      console.error("Profile lookup failed:", profileError.message);
      return json({ error: "Tidak dapat memeriksa hak akses akun." }, 500);
    }

    // Di database/aplikasi ini role guru disimpan sebagai "admin".
    // Aktor kedua adalah siswa dengan role "siswa".
    if (!profile || profile.role !== "admin") {
      return json(
        { error: "Hanya akun guru yang dapat membuat QR absensi." },
        403,
      );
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
      return json({ error: "Format data sesi tidak valid." }, 400);
    }

    const input = body as Record<string, unknown>;
    const date = typeof input.session_date === "string"
      ? input.session_date
      : "";
    const prayer = typeof input.prayer_name === "string"
      ? input.prayer_name
      : "";
    const minutes = Number(input.valid_minutes);
    const note = input.note === undefined ? "" : input.note;

    const allowedPrayers = ["Subuh", "Dzuhur", "Ashar", "Maghrib", "Isya"];
    const allowedMinutes = [5, 10, 15, 20];

    if (
      !isRealDate(date) ||
      !allowedPrayers.includes(prayer) ||
      !allowedMinutes.includes(minutes) ||
      typeof note !== "string"
    ) {
      return json({ error: "Data sesi absensi tidak valid." }, 400);
    }

    if (date !== jakartaToday()) {
      return json(
        { error: "Sesi absensi hanya dapat dibuat untuk tanggal hari ini." },
        400,
      );
    }

    const { data: settings, error: settingsError } = await admin
      .from("school_settings")
      .select("school_start_time, school_end_time")
      .eq("id", true)
      .maybeSingle();

    if (settingsError) {
      console.error("School settings lookup failed:", settingsError.message);
      return json({ error: "Gagal membaca pengaturan jam sekolah." }, 503);
    }

    if (!settings) {
      return json({ error: "Pengaturan jam sekolah belum tersedia." }, 503);
    }

    const schoolStart = validSchoolTime(settings.school_start_time);
    const schoolEnd = validSchoolTime(settings.school_end_time);

    if (!schoolStart || !schoolEnd || schoolStart > schoolEnd) {
      console.error("Invalid school operating hours:", {
        school_start_time: settings.school_start_time,
        school_end_time: settings.school_end_time,
      });
      return json({ error: "Pengaturan jam sekolah tidak valid." }, 503);
    }

    const currentTime = jakartaTime();

    if (currentTime < schoolStart || currentTime > schoolEnd) {
      return json(
        {
          error:
            `Pembuatan QR hanya diizinkan pukul ${schoolStart}–${schoolEnd} WIB.`,
        },
        403,
      );
    }

    const token = `${crypto.randomUUID()}.${crypto.randomUUID()}`;
    const requestedExpiry = Date.now() + minutes * 60_000;

    // Waktu penutupan sekolah dihitung dalam zona waktu WIB (UTC+07:00).
    const schoolClose = new Date(
      `${date}T${schoolEnd}:00+07:00`,
    ).getTime();

    const expiryTime = Math.min(requestedExpiry, schoolClose);

    if (expiryTime <= Date.now()) {
      return json(
        { error: "Tidak cukup waktu tersisa sebelum sekolah tutup." },
        400,
      );
    }

    const { data, error: insertError } = await admin
      .from("attendance_sessions")
      .insert({
        created_by: user.id,
        session_date: date,
        prayer_name: prayer,
        token_hash: await sha256(token),
        expires_at: new Date(expiryTime).toISOString(),
        note: note.trim().slice(0, 180),
      })
      .select("id, session_date, prayer_name, expires_at")
      .single();

    if (insertError || !data) {
      // Detail lengkap masuk ke Supabase Logs untuk memudahkan diagnosis.
      console.error("Attendance session insert failed:", {
        message: insertError?.message,
        code: insertError?.code,
        details: insertError?.details,
        hint: insertError?.hint,
      });

      return json(
        { error: "Gagal membuat sesi absensi. Periksa struktur tabel dan Supabase Logs." },
        500,
      );
    }

    // Beri tahu seluruh akun siswa bahwa guru membuka sesi absensi.
    // Penyisipan dilakukan server-side menggunakan service-role.
    const { data: students, error: studentsError } = await admin
      .from("profiles")
      .select("id")
      .eq("role", "siswa");

    if (studentsError) {
      console.error("Student notification recipients lookup failed:", studentsError.message);
    } else if (students?.length) {
      const dateLabel = new Intl.DateTimeFormat("id-ID", {
        timeZone: "Asia/Jakarta",
        day: "numeric",
        month: "long",
        year: "numeric",
      }).format(new Date(`${date}T00:00:00+07:00`));

      const notificationRows = students.map((student) => ({
        recipient_id: student.id,
        created_by: user.id,
        title: `Jadwal Absensi ${prayer} Dibuka`,
        message: `Guru telah membuat sesi absensi sholat ${prayer} untuk ${dateLabel}. Silakan buka menu Scan QR dan lakukan absensi sesuai jadwal.`,
        type: "info",
      }));

      const { error: notificationError } = await admin
        .from("notifications")
        .insert(notificationRows);

      if (notificationError) {
        console.error("Schedule notifications insert failed:", notificationError.message);
      }
    }

    // Token asli hanya dikirim ke guru pemanggil; database hanya menyimpan hash.
    return json({ ...data, token });
  } catch (error) {
    console.error(
      "create-session failed:",
      error instanceof Error ? error.message : "Unknown error",
    );

    return json({ error: "Terjadi kesalahan server saat membuat sesi QR." }, 500);
  }
});
