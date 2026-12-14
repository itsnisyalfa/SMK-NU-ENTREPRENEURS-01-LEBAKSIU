import { createClient } from "npm:@supabase/supabase-js@2";

const corsHeaders = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Headers":
    "authorization, x-client-info, apikey, content-type",
  "Access-Control-Allow-Methods": "POST, OPTIONS",
};

function json(data: unknown, status = 200): Response {
  return new Response(JSON.stringify(data), {
    status,
    headers: { ...corsHeaders, "Content-Type": "application/json" },
  });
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

    const authHeader = req.headers.get("Authorization") ?? "";
    const tokenMatch = authHeader.match(/^Bearer\s+(.+)$/i);

    if (!tokenMatch) {
      return json({ error: "Unauthorized" }, 401);
    }

    const caller = createClient(supabaseUrl, anonKey, {
      auth: {
        autoRefreshToken: false,
        persistSession: false,
      },
      global: {
        headers: { Authorization: authHeader },
      },
    });

    const { data: userData, error: authError } =
      await caller.auth.getUser(tokenMatch[1]);

    const user = userData.user;

    if (authError || !user) {
      return json({ error: "Unauthorized" }, 401);
    }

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
      .single();

    if (profileError) {
      console.error("Admin profile lookup failed");
      return json({ error: "Tidak dapat memeriksa hak akses." }, 500);
    }

    if (profile?.role !== "admin") {
      return json({ error: "Akses ditolak." }, 403);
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
      return json({ error: "Format data tidak valid." }, 400);
    }

    const input = body as Record<string, unknown>;

    const fullName =
      typeof input.full_name === "string" ? input.full_name.trim() : "";

    const nis =
      typeof input.nis === "string" ? input.nis.trim() : "";

    const password =
      typeof input.password === "string" ? input.password : "";

    const classId =
      input.class_id === undefined || input.class_id === ""
        ? null
        : input.class_id;

    if (
      !fullName ||
      fullName.length > 150 ||
      !nis ||
      nis.length > 50 ||
      password.length < 8 ||
      password.length > 128
    ) {
      return json(
        {
          error:
            "Nama dan NIS wajib diisi. Password harus 8–128 karakter.",
        },
        400,
      );
    }

    const email = `${nis}@login.smknu.local`;

    const { data: created, error: createError } =
      await admin.auth.admin.createUser({
        email,
        password,
        email_confirm: true,
        user_metadata: { full_name: fullName },
      });

    if (createError || !created.user) {
      console.error(
        "Auth user creation failed:",
        createError?.message ?? "User was not returned",
      );
      return json(
        { error: "Gagal membuat akun. Periksa apakah NIS sudah digunakan." },
        409,
      );
    }

    const { error: profileInsertError } = await admin
      .from("profiles")
      .insert({
        id: created.user.id,
        full_name: fullName,
        nis,
        class_id: classId,
        role: "siswa",
      });

    if (profileInsertError) {
      console.error(
        "Student profile insert failed:",
        profileInsertError.message,
      );

      const { error: cleanupError } =
        await admin.auth.admin.deleteUser(created.user.id);

      if (cleanupError) {
        console.error(
          "Failed to clean up Auth user:",
          cleanupError.message,
        );
      }

      return json(
        {
          error:
            "Profil siswa gagal disimpan. Periksa NIS dan kelas, lalu coba lagi.",
        },
        409,
      );
    }

    return json({ message: "Akun siswa berhasil dibuat." }, 201);
  } catch (error) {
    console.error(
      "create-user failed:",
      error instanceof Error ? error.message : "Unknown error",
    );

    return json({ error: "Terjadi kesalahan server." }, 500);
  }
});