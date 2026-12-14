const { createClient } = supabase;

let sb = null;
let currentUser = null;
let profile = null;
let activeView = "dashboard";
let scanner = null;

const $ = id => document.getElementById(id);

const today = () => {
    const p = new Intl.DateTimeFormat("en-CA", {
        timeZone: "Asia/Jakarta",
        year: "numeric",
        month: "2-digit",
        day: "2-digit"
    }).formatToParts(new Date());

    const v = Object.fromEntries(p.map(x => [x.type, x.value]));

    return `${v.year}-${v.month}-${v.day}`;
};

const fmtDate = d => new Date(d + "T00:00:00").toLocaleDateString("id-ID", {
    day: "numeric",
    month: "long",
    year: "numeric"
});

const fmtTime = t => (t || "").slice(0, 5);

const safe = s => String(s ?? "").replace(/[&<>"']/g, c => ({
    "&": "&amp;",
    "<": "&lt;",
    ">": "&gt;",
    '"': "&quot;",
    "'": "&#39;"
}[c]));

function toast(msg, type = "success") {
    const el = document.createElement("div");

    el.className = "toast " + type;
    el.textContent = msg;

    $("toast-stack").append(el);

    setTimeout(() => el.remove(), 3500);
}

function configured() {
    return window.SUPABASE_URL?.startsWith("https://") &&
        !window.SUPABASE_URL.includes("PROJECT-ID") &&
        window.SUPABASE_ANON_KEY &&
        !window.SUPABASE_ANON_KEY.includes("SUPABASE_ANON_KEY");
}

function setYear() {
    $("year").textContent = $("footer-year").textContent = new Date().getFullYear();

    $("top-date").textContent = new Intl.DateTimeFormat("id-ID", {
        timeZone: "Asia/Jakarta",
        weekday: "long",
        day: "numeric",
        month: "long",
        year: "numeric"
    }).format(new Date());
}

function showLogin() {
    $("login-screen").classList.remove("hidden");
    $("app-shell").classList.add("hidden");
}

function showApp() {
    $("login-screen").classList.add("hidden");
    $("app-shell").classList.remove("hidden");
}

function navItems() {
    const items = profile?.role === "admin"
        ? [
            ["dashboard", "grid", "Ringkasan"],
            ["students", "users", "Data Siswa"],
            ["schedules", "clock", "Jadwal Sholat"],
            ["qr", "qr", "Buat QR Absensi"],
            ["reports", "chart", "Laporan Absensi"],
            ["profile", "user", "Profil Akun"]
        ]
        : [
            ["dashboard", "grid", "Beranda Saya"],
            ["scan", "scan", "Scan QR Absensi"],
            ["history", "clock", "Riwayat Absensi"],
            ["profile", "user", "Profil Saya"]
        ];

    return items;
}

function navIcon(name) {
    const paths = {
        grid: '<rect x="3" y="3" width="7" height="7" rx="1"/><rect x="14" y="3" width="7" height="7" rx="1"/><rect x="3" y="14" width="7" height="7" rx="1"/><rect x="14" y="14" width="7" height="7" rx="1"/>',
        users: '<path d="M16 20v-1.5a4 4 0 0 0-4-4H6a4 4 0 0 0-4 4V20M9 11a4 4 0 1 0 0-8 4 4 0 0 0 0 8ZM16 3.2a4 4 0 0 1 0 7.6M22 20v-1.5a4 4 0 0 0-3-3.87"/>',
        clock: '<circle cx="12" cy="12" r="9"/><path d="M12 7v5l3 2"/>',
        qr: '<rect x="3" y="3" width="7" height="7"/><rect x="14" y="3" width="7" height="7"/><rect x="3" y="14" width="7" height="7"/><path d="M14 14h3v3h-3zM20 14v2m-3 5h4v-4"/>',
        chart: '<path d="M4 19V5m0 14h16M8 15l3-4 3 2 5-7"/>',
        user: '<circle cx="12" cy="8" r="4"/><path d="M4 21a8 8 0 0 1 16 0"/>',
        scan: '<path d="M4 8V4h4m8 0h4v4m0 8v4h-4m-8 0H4v-4M7 12h10"/>'
    };
    return `<svg viewBox="0 0 24 24" aria-hidden="true">${paths[name] || paths.grid}</svg>`;
}

function renderStudentNav() {
    const nav = $("student-bottom-nav");
    if (!nav) return;
    nav.innerHTML = [
        ["dashboard", "grid", "Beranda"],
        ["scan", "scan", "Scan QR"],
        ["history", "clock", "Riwayat"],
        ["profile", "user", "Profil"]
    ].map(([id, ico, label]) =>
        `<button class="student-tab ${activeView === id ? "active" : ""}" data-student-view="${id}">
            <span>${navIcon(ico)}</span>
            <small>${label}</small>
        </button>`
    ).join("");

    nav.querySelectorAll("[data-student-view]").forEach(b => {
        b.onclick = () => navigate(b.dataset.studentView);
    });
}

function renderNav() {
    $("main-nav").innerHTML = navItems().map(([id, ico, label]) =>
        `<button class="nav-item ${id === activeView ? "active" : ""}" data-view="${id}">
            <span>${navIcon(ico)}</span>
            ${label}
        </button>`
    ).join("");

    document.querySelectorAll("[data-view]").forEach(b => {
        b.onclick = () => navigate(b.dataset.view);
    });

    renderStudentNav();
}

function navigate(view) {
    if (!navItems().some(x => x[0] === view)) return;

    activeView = view;

    document.querySelectorAll(".view").forEach(v => {
        v.classList.add("hidden");
    });

    $("view-" + view).classList.remove("hidden");

    $("crumb-current").textContent =
        navItems().find(x => x[0] === view)?.[2] || "Dashboard";
    const back = $("header-back");
    if (back) back.classList.add("hidden");

    const mainLabel = profile?.role === "admin" ? "Ringkasan" : "Beranda Saya";
    if (back) back.onclick = () => navigate("dashboard");

    renderNav();

    $("sidebar").classList.remove("open");

    ({
        dashboard: loadDashboard,
        students: loadStudents,
        schedules: loadSchedules,
        qr: loadQR,
        reports: loadReports,
        scan: loadScan,
        history: loadHistory,
        profile: loadProfile
    }[view])?.();
}

async function getProfile(user) {
    const { data, error } = await sb
        .from("profiles")
        .select("*,classes(name)")
        .eq("id", user.id)
        .single();

    if (error) throw error;

    if (!data.full_name || /^\d+$/.test(String(data.full_name).trim())) {
        data.full_name = user.user_metadata?.full_name &&
            !/^\d+$/.test(String(user.user_metadata.full_name).trim())
            ? user.user_metadata.full_name
            : "Nama belum diatur";
    }

    const extra = await sb
        .from("profiles")
        .select("avatar_url,reminder_enabled,reminder_minutes")
        .eq("id", user.id)
        .maybeSingle();

    if (!extra.error && extra.data) {
        Object.assign(data, extra.data);
    }

    return data;
}

async function login(e) {
    e.preventDefault();

    if (!configured()) {
        $("login-error").textContent =
            "Konfigurasi Supabase belum diisi. Buka js/config.js terlebih dahulu.";

        return;
    }

    const id = $("login-id").value.trim();
    const password = $("login-password").value;

    $("login-submit").disabled = true;
    $("login-submit").textContent = "Memeriksa akun...";

    try {
        const email = id.includes("@") ? id : `${id}@login.smknu.local`;

        const { data, error } = await sb.auth.signInWithPassword({
            email,
            password
        });

        if (error) throw error;

        currentUser = data.user;
        profile = await getProfile(currentUser);

        await enterApp();
    } catch (err) {
        $("login-error").textContent =
            err.message === "Invalid login credentials"
                ? "NIS/email atau kata sandi tidak sesuai."
                : err.message;
    } finally {
        $("login-submit").disabled = false;
        $("login-submit").textContent = "Masuk ke Aplikasi";
    }
}

async function logout() {
    if (scanner) {
        try {
            await scanner.stop();
        } catch {}
    }

    if (reminderTimer) clearInterval(reminderTimer);
    if (serverNotificationTimer) clearInterval(serverNotificationTimer);
    if (dashboardClockTimer) clearInterval(dashboardClockTimer);

    await sb?.auth.signOut();

    currentUser = profile = null;

    showLogin();
}

function heading(title, desc, action = "") {
    return `<div class="page-heading">
        <div>
            <h1>${title}</h1>
            <p>${desc}</p>
        </div>
        ${action}
    </div>`;
}

function panel(title, body, sub = "") {
    return `<section class="panel">
        <div class="panel-head">
            <div>
                <h3>${title}</h3>
                ${sub ? `<p>${sub}</p>` : ""}
            </div>
        </div>
        ${body}
    </section>`;
}

function empty(msg) {
    return `<div class="empty-state">${msg}</div>`;
}

function statusBadge(s) {
    let c = s === "Hadir"
        ? ""
        : s === "Izin"
            ? "pending"
            : s === "Alpha"
                ? "danger"
                : "neutral";

    return `<span class="badge ${c}">${safe(s || "Belum absen")}</span>`;
}

async function loadStudents() {
    if (profile.role !== "admin") return;

    const [{ data: classes }, { data: students }] = await Promise.all([
        sb.from("classes").select("*").order("name"),
        sb.from("profiles")
            .select("id,full_name,nis,class_id,classes(name)")
            .eq("role", "siswa")
            .order("full_name")
    ]);

    const parseFnError = async (error, data) => {
        if (data?.error) return data.error;
        if (error?.context) {
            try {
                const body = await error.context.json();
                if (body?.error) return body.error;
            } catch {}
        }
        return error?.message || "Terjadi kesalahan pada server.";
    };

    $("view-students").innerHTML =
        heading(
            "Data Siswa",
            "Kelola data siswa yang terdaftar di SMK NU Entrepreneur 01 Lebaksiu."
        ) +
        `<section class="panel">
            <div class="panel-head">
                <div>
                    <h3>Tambah Data Siswa</h3>
                    <p>Akun autentikasi siswa dibuat melalui fungsi admin sekolah.</p>
                </div>
            </div>

            <form id="student-form">
                <div class="form-grid">
                    <div class="form-field">
                        <label>Nama lengkap</label>
                        <input id="st-name" required>
                    </div>

                    <div class="form-field">
                        <label>NIS</label>
                        <input id="st-nis" required>
                    </div>

                    <div class="form-field">
                        <label>Kelas</label>
                        <select id="st-class" required>
                            <option value="">Pilih kelas</option>
                            ${(classes || []).map(c =>
                                `<option value="${c.id}">${safe(c.name)}</option>`
                            ).join("")}
                        </select>
                        <div class="table-actions" style="margin-top:8px; display:flex; gap:6px; flex-wrap:wrap;">
                            <button type="button" class="btn btn-outline btn-sm" id="add-class">+ Tambah Kelas</button>
                            <button type="button" class="btn btn-outline btn-sm" id="edit-class">Edit Kelas</button>
                            <button type="button" class="btn btn-danger btn-sm" id="delete-class">Hapus Kelas</button>
                        </div>
                    </div>

                    <div class="form-field">
                        <label>Password awal</label>
                        <input id="st-pass" type="password" minlength="8" required>
                    </div>
                </div>

                <div class="form-actions">
                    <button class="btn btn-primary" type="submit" id="st-submit">Simpan Siswa</button>
                </div>

                <p class="muted" id="student-form-msg"></p>
            </form>
        </section>` +
        panel(
            "Daftar Siswa",
            `<div class="toolbar" style="margin-bottom:12px">
                <input class="field-control" id="student-search" placeholder="Cari nama atau NIS...">
            </div>

            <div class="table-wrap">
                <table>
                    <thead>
                        <tr>
                            <th>Nama Siswa</th>
                            <th>NIS</th>
                            <th>Kelas</th>
                            <th>Aksi</th>
                        </tr>
                    </thead>

                    <tbody id="student-rows">
                        ${(students || []).map(s =>
                            `<tr>
                                <td>${safe(s.full_name)}</td>
                                <td>${safe(s.nis || "-")}</td>
                                <td>${safe(s.classes?.name || "-")}</td>
                                <td><div class="table-actions">
                                    <button class="btn btn-outline btn-sm" data-edit-student="${s.id}">Edit</button>
                                    <button class="btn btn-danger btn-sm" data-delete-student="${s.id}">Hapus</button>
                                </div></td>
                            </tr>`
                        ).join("") || `<tr><td colspan="4">${empty("Belum ada data siswa.")}</td></tr>`}
                    </tbody>
                </table>
            </div>`
        );

    $("student-search").oninput = e => {
        const q = e.target.value.toLowerCase();
        document.querySelectorAll("#student-rows tr").forEach(r => {
            r.style.display = r.textContent.toLowerCase().includes(q) ? "" : "none";
        });
    };

    document.querySelectorAll("[data-edit-student]").forEach(btn => {
        btn.onclick = async () => {
            const student = (students || []).find(x => x.id === btn.dataset.editStudent);
            if (!student) return;

            const name = prompt("Nama lengkap siswa:", student.full_name || "");
            if (name === null || !name.trim()) return;

            const nis = prompt("NIS siswa:", student.nis || "");
            if (nis === null || !nis.trim()) return;

            const classNames = (classes || []).map(c => c.name).join(", ");
            const selected = prompt("Masukkan nama kelas yang tersedia:\n" + classNames, student.classes?.name || "");
            if (selected === null) return;

            const klass = (classes || []).find(c => c.name.toLowerCase() === selected.trim().toLowerCase());
            if (!klass) return toast("Kelas tidak ditemukan. Pastikan penulisan sesuai.", "error");

            const newPassword = prompt("Password baru (kosongkan jika tidak ingin mengubah password):", "");
            if (newPassword === null) return;
            if (newPassword && newPassword.length < 8) {
                return toast("Password baru minimal 8 karakter.", "error");
            }

            const { data: { session } } = await sb.auth.getSession();
            const { data, error } = await sb.functions.invoke("update-user", {
                headers: session?.access_token ? { Authorization: `Bearer ${session.access_token}` } : {},
                body: {
                    user_id: student.id,
                    full_name: name.trim(),
                    nis: nis.trim(),
                    class_id: klass.id,
                    password: newPassword || undefined
                }
            });

            if (error || data?.error) {
                const errMsg = await parseFnError(error, data);
                return toast(errMsg, "error");
            }

            toast("Data siswa berhasil diperbarui.");
            loadStudents();
        };
    });

    document.querySelectorAll("[data-delete-student]").forEach(btn => {
        btn.onclick = async () => {
            const student = (students || []).find(x => x.id === btn.dataset.deleteStudent);
            if (!student || !confirm(`Hapus akun siswa ${student.full_name}? Tindakan ini tidak dapat dibatalkan.`)) return;

            const { data: { session } } = await sb.auth.getSession();
            const { data, error } = await sb.functions.invoke("delete-user", {
                headers: session?.access_token ? { Authorization: `Bearer ${session.access_token}` } : {},
                body: { user_id: student.id }
            });

            if (error || data?.error) {
                const errMsg = await parseFnError(error, data);
                return toast(errMsg, "error");
            }

            toast("Akun siswa berhasil dihapus.");
            loadStudents();
        };
    });

    $("add-class").onclick = async () => {
        const name = prompt("Nama kelas baru (contoh: X AKL 1):");
        if (!name?.trim()) return;
        const { error } = await sb.from("classes").insert({ name: name.trim() });
        if (error) return toast("Gagal menambah kelas: " + error.message, "error");
        toast("Kelas berhasil ditambahkan.");
        loadStudents();
    };

    $("edit-class").onclick = async () => {
        const classId = $("st-class").value;
        if (!classId) return toast("Pilih kelas pada dropdown terlebih dahulu untuk diedit.", "error");

        const currentClass = (classes || []).find(c => String(c.id) === String(classId));
        const newName = prompt("Ubah nama kelas:", currentClass?.name || "");
        if (!newName?.trim() || newName.trim() === currentClass?.name) return;

        const { error } = await sb.from("classes").update({ name: newName.trim() }).eq("id", classId);
        if (error) return toast("Gagal mengubah kelas: " + error.message, "error");
        toast("Nama kelas berhasil diperbarui.");
        loadStudents();
    };

    $("delete-class").onclick = async () => {
        const classId = $("st-class").value;
        if (!classId) return toast("Pilih kelas pada dropdown terlebih dahulu untuk dihapus.", "error");

        const currentClass = (classes || []).find(c => String(c.id) === String(classId));
        if (!confirm(`Yakin ingin menghapus kelas "${currentClass?.name}"?`)) return;

        const { error } = await sb.from("classes").delete().eq("id", classId);
        if (error) return toast("Gagal menghapus kelas (pastikan tidak ada siswa di kelas ini): " + error.message, "error");
        toast("Kelas berhasil dihapus.");
        loadStudents();
    };

    $("student-form").onsubmit = async e => {
        e.preventDefault();

        const btn = $("st-submit");
        const msg = $("student-form-msg");
        btn.disabled = true;
        msg.textContent = "Membuat akun siswa...";

        const { data: { session } } = await sb.auth.getSession();
        const { data, error } = await sb.functions.invoke("create-user", {
            headers: session?.access_token ? { Authorization: `Bearer ${session.access_token}` }  : {},
        
            body: {
                full_name: $("st-name").value.trim(),
                nis: $("st-nis").value.trim(),
                password: $("st-pass").value,
                class_id: $("st-class").value || null
            }});
            
            btn.disabled = false;
                if (error || data?.error) {
                const errMsg = await parseFnError(error, data);
                msg.textContent = errMsg;
                toast(errMsg, "error");
                return;
            }
            toast(data.message || "Akun siswa berhasil dibuat.");
            e.target.reset();
            loadStudents();
        };
    }
async function loadSchedules() {
    if (profile.role !== "admin") return;

    const [{ data, error }, { data: settings }] = await Promise.all([
        sb.from("prayer_schedules").select("*").order("sort_order"),
        sb.from("school_settings").select("*").eq("id", true).single()
    ]);

    if (error) {
        toast(error.message, "error");
        return;
    }

    $("view-schedules").innerHTML =
        heading(
            "Jadwal Sholat",
            "Atur jadwal informasi sholat dan batas jam operasional absensi sekolah."
        ) +
        `<section class="panel">
            <div class="panel-head">
                <div>
                    <h3>Jam Operasional Sekolah</h3>
                    <p>QR hanya dapat dibuat dalam rentang waktu ini.</p>
                </div>
            </div>

            <form id="school-hours-form">
                <div class="form-grid">
                    <div class="form-field">
                        <label>Jam mulai sekolah</label>
                        <input type="time" id="school-start" value="${fmtTime(settings?.school_start_time || "06:30")}" required>
                    </div>

                    <div class="form-field">
                        <label>Jam selesai sekolah</label>
                        <input type="time" id="school-end" value="${fmtTime(settings?.school_end_time || "15:30")}" required>
                    </div>
                </div>

                <div class="form-actions">
                    <button class="btn btn-primary">Simpan Jam Sekolah</button>
                </div>
            </form>
        </section>

        <section class="panel">
            <div class="panel-head">
                <div>
                    <h3>Jadwal Sholat</h3>
                    <p>Jadwal ini tetap tampil pada akun siswa meskipun jam sekolah sudah selesai.</p>
                </div>
            </div>

            <form id="schedule-form">
                <div class="form-grid">
                    ${(data || []).map(p =>
                        `<div class="form-field">
                            <label>${safe(p.name)}</label>
                            <input type="time" data-id="${p.id}" value="${fmtTime(p.prayer_time)}" required>
                        </div>`
                    ).join("")}
                </div>

                <div class="form-actions">
                    <button class="btn btn-primary">Simpan Jadwal Sholat</button>
                </div>
            </form>
        </section>

        <div class="status-note info">
            Jadwal sholat berfungsi sebagai pengingat. Jadwal tidak otomatis membuka absensi.
            Guru harus membuat sesi QR, dan server menolak pembuatan QR di luar jam operasional sekolah.
        </div>`;

    $("school-hours-form").onsubmit = async e => {
        e.preventDefault();

        const start = $("school-start").value;
        const end = $("school-end").value;

        if (start >= end) {
            toast("Jam selesai harus setelah jam mulai.", "error");
            return;
        }

        const { error } = await sb.from("school_settings").update({
            school_start_time: start,
            school_end_time: end,
            updated_at: new Date().toISOString()
        }).eq("id", true);

        if (error) {
            toast(error.message, "error");
        } else {
            toast("Jam operasional sekolah disimpan.");
        }
    };

    $("schedule-form").onsubmit = async e => {
        e.preventDefault();

        for (const input of e.target.querySelectorAll("input")) {
            const { error } = await sb.from("prayer_schedules").update({
                prayer_time: input.value,
                updated_at: new Date().toISOString()
            }).eq("id", input.dataset.id);

            if (error) {
                toast(error.message, "error");
                return;
            }
        }

        toast("Jadwal sholat berhasil diperbarui.");

        loadSchedules();
    };
}

async function loadQR() {
    if (profile.role !== "admin") return;

    const { data: schedules } = await sb
        .from("prayer_schedules")
        .select("*")
        .order("sort_order");

    $("view-qr").innerHTML =
        heading(
            "Buat QR Absensi",
            "Guru membuat dan mengaktifkan sesi absensi sesuai jam kegiatan sekolah."
        ) +
        `<div class="qr-layout">
            <section class="panel">
                <div class="panel-head">
                    <div>
                        <h3>Pengaturan Sesi</h3>
                        <p>QR hanya berlaku pada sesi dan batas waktu yang ditetapkan.</p>
                    </div>
                </div>

                <form id="qr-form">
                    <div class="form-grid">
                        <div class="form-field">
                            <label>Tanggal</label>
                            <input id="qr-date" type="date" value="${today()}" min="${today()}" required>
                        </div>

                        <div class="form-field">
                            <label>Jenis sholat</label>
                            <select id="qr-prayer">
                                ${(schedules || []).map(s =>
                                    `<option>${safe(s.name)}</option>`
                                ).join("")}
                            </select>
                        </div>

                        <div class="form-field">
                            <label>Masa berlaku</label>
                            <select id="qr-minutes">
                                <option value="5">5 menit</option>
                                <option value="10" selected>10 menit</option>
                                <option value="15">15 menit</option>
                                <option value="20">20 menit</option>
                            </select>
                        </div>

                        <div class="form-field">
                            <label>Catatan (opsional)</label>
                            <input id="qr-note" placeholder="Contoh: Mushola utama">
                        </div>
                    </div>

                    <div class="form-actions">
                        <button class="btn btn-primary" type="submit">Buat & Aktifkan QR</button>
                    </div>
                </form>

                <div class="status-note warn" style="margin-top:16px">
                    QR hanya dibagikan saat kegiatan sekolah. Setelah jam kegiatan berakhir
                    atau masa berlaku habis, sesi tidak dapat digunakan untuk absensi.
                </div>
            </section>

            <section class="panel">
                <div class="panel-head">
                    <h3>QR Code Sesi</h3>
                </div>

                <div class="qr-preview" id="qr-preview">
                    <svg viewBox="0 0 24 24" style="width:42px;height:42px;color:#9db0bb">
                        <rect x="3" y="3" width="7" height="7"/>
                        <rect x="14" y="3" width="7" height="7"/>
                        <rect x="3" y="14" width="7" height="7"/>
                        <path d="M14 14h3v3h-3zM20 14v2m-3 5h4v-4"/>
                    </svg>

                    <h3>QR belum dibuat</h3>
                    <p>Atur sesi absensi lalu tekan Buat & Aktifkan QR.</p>
                </div>
            </section>
        </div>

        <section class="panel">
            <div class="panel-head">
                <h3>Sesi QR Hari Ini</h3>
            </div>

            <div id="active-sessions">${empty("Memuat sesi...")}</div>
        </section>`;

    $("qr-form").onsubmit = async e => {
        e.preventDefault();

        const { data, error } = await sb.functions.invoke("create-session", {
            body: {
                session_date: $("qr-date").value,
                prayer_name: $("qr-prayer").value,
                valid_minutes: Number($("qr-minutes").value),
                note: $("qr-note").value
            }
        });

        if (error) {
            let detail = error.message || "Permintaan gagal.";

            try {
                if (error.context && typeof error.context.json === "function") {
                    const body = await error.context.json();
                    detail = body.error || body.message || detail;
                }
            } catch {}

            toast("Tidak dapat membuat QR: " + detail, "error");

            console.error("create-session error:", error);

            return;
        }

        const token = data.token;
        const expires = new Date(data.expires_at);

        $("qr-preview").innerHTML =
            `<div id="qrcode"></div>
            <h3>${safe(data.prayer_name)} · ${fmtDate(data.session_date)}</h3>
            <p>Berlaku sampai ${expires.toLocaleTimeString("id-ID", {
                hour: "2-digit",
                minute: "2-digit"
            })}</p>
            <button class="btn btn-outline btn-sm" id="print-qr">Cetak QR</button>`;

        new QRCode($("qrcode"), {
            text: token,
            width: 190,
            height: 190
        });

        $("print-qr").onclick = () => window.print();

        toast("QR absensi berhasil dibuat.");

        loadActiveSessions();
    };

    loadActiveSessions();
}

async function loadActiveSessions() {
    const { data } = await sb
        .from("attendance_sessions")
        .select("id,prayer_name,session_date,expires_at,is_active")
        .eq("session_date", today())
        .order("created_at", { ascending: false });

    $("active-sessions").innerHTML = (data || []).map(s =>
        `<div class="profile-card" style="margin-bottom:8px">
            <div class="stat-icon">
                <svg viewBox="0 0 24 24">
                    <rect x="3" y="3" width="7" height="7"/>
                    <rect x="14" y="3" width="7" height="7"/>
                    <rect x="3" y="14" width="7" height="7"/>
                    <path d="M14 14h3v3h-3z"/>
                </svg>
            </div>

            <div style="flex:1">
                <b>${safe(s.prayer_name)}</b>
                <div class="muted">
                    ${fmtDate(s.session_date)} · berakhir
                    ${new Date(s.expires_at).toLocaleTimeString("id-ID", {
                        hour: "2-digit",
                        minute: "2-digit"
                    })}
                </div>
            </div>

            ${s.is_active && new Date(s.expires_at) > new Date()
                ? '<span class="badge">Aktif</span>'
                : '<span class="badge neutral">Ditutup</span>'}

            <button class="btn btn-outline btn-sm" data-close="${s.id}">Tutup</button>
        </div>`
    ).join("") || empty("Belum ada sesi QR hari ini.");

    document.querySelectorAll("[data-close]").forEach(b => {
        b.onclick = async () => {
            const { error } = await sb
                .from("attendance_sessions")
                .update({ is_active: false })
                .eq("id", b.dataset.close);

            if (error) {
                toast(error.message, "error");
            } else {
                toast("Sesi QR ditutup.");
                loadActiveSessions();
            }
        };
    });
}

async function loadReports() {
    if (profile.role !== "admin") return;

    $("view-reports").innerHTML =
        heading(
            "Laporan Absensi",
            "Pantau kehadiran siswa berdasarkan tanggal dan jenis sholat."
        ) +
        `<section class="panel">
            <div class="toolbar" style="margin-bottom:15px">
                <input class="field-control" type="date" id="rep-date" value="${today()}">

                <select class="field-control" id="rep-prayer">
                    <option value="">Semua sholat</option>
                    <option>Subuh</option>
                    <option>Dzuhur</option>
                    <option>Ashar</option>
                    <option>Maghrib</option>
                    <option>Isya</option>
                </select>

                <button class="btn btn-primary btn-sm" id="rep-filter">Tampilkan</button>
                <button class="btn btn-outline btn-sm" id="rep-export">Unduh CSV</button>
            </div>

            <div id="report-results">
                ${empty("Pilih filter untuk menampilkan laporan.")}
            </div>
        </section>`;

    async function query() {
        let q = sb
            .from("attendance")
            .select("id,created_at,attendance_date,prayer_name,status,profiles(full_name,nis,classes(name))")
            .eq("attendance_date", $("rep-date").value);

        if ($("rep-prayer").value) {
            q = q.eq("prayer_name", $("rep-prayer").value);
        }

        const { data, error } = await q.order("prayer_name");

        if (error) {
            toast(error.message, "error");
            return [];
        }

        return data || [];
    }

    let rows = [];

    $("rep-filter").onclick = async () => {
        rows = await query();

        $("report-results").innerHTML = rows.length
            ? `<div class="table-wrap">
                <table>
                    <thead>
                        <tr>
                            <th>Nama</th>
                            <th>NIS</th>
                            <th>Kelas</th>
                            <th>Tanggal</th>
                            <th>Jam Scan</th>
                            <th>Sholat</th>
                            <th>Status</th>
                            <th>Bukti</th>
                        </tr>
                    </thead>

                    <tbody>
                        ${rows.map(r =>
                            `<tr>
                                <td>${safe(r.profiles?.full_name || "Nama belum diatur")}</td>
                                <td>${safe(r.profiles?.nis)}</td>
                                <td>${safe(r.profiles?.classes?.name)}</td>
                                <td>${fmtDate(r.attendance_date)}</td>
                                <td>${new Date(r.created_at).toLocaleTimeString("id-ID", {
                                    timeZone: "Asia/Jakarta",
                                    hour: "2-digit",
                                    minute: "2-digit"
                                })} WIB</td>
                                <td>${safe(r.prayer_name)}</td>
                                <td>${statusBadge(r.status)}</td>
                                <td>
                                    <button class="btn btn-outline btn-sm" data-evidence="${r.id}">
                                        Lihat bukti
                                    </button>
                                </td>
                            </tr>`
                        ).join("")}
                    </tbody>
                </table>
            </div>`
            : empty("Tidak ada data absensi untuk filter ini.");

        document.querySelectorAll("[data-evidence]").forEach(b => {
            b.onclick = () => showEvidenceDetail(
                b.dataset.evidence,
                rows.find(r => r.id === b.dataset.evidence)
            );
        });
    };

    $("rep-export").onclick = async () => {
        if (!rows.length) rows = await query();

        const csv = [
            "Tanggal,Nama,NIS,Kelas,Sholat,Status",
            ...rows.map(r =>
                [
                    r.attendance_date,
                    r.profiles?.full_name,
                    r.profiles?.nis,
                    r.profiles?.classes?.name,
                    r.prayer_name,
                    r.status
                ].map(x => `"${String(x ?? "").replaceAll('"', '""')}"`).join(",")
            )
        ].join("\n");

        const a = document.createElement("a");

        a.href = URL.createObjectURL(
            new Blob(["\ufeff" + csv], {
                type: "text/csv;charset=utf-8"
            })
        );

        a.download = "laporan-absensi-sholat.csv";
        a.click();

        URL.revokeObjectURL(a.href);
    };
}

async function showEvidenceDetail(attendanceId, row) {
    const { data, error } = await sb
        .from("attendance_evidence")
        .select("storage_path,region,created_at,latitude,longitude")
        .eq("attendance_id", attendanceId)
        .maybeSingle();

    if (error) {
        toast(error.message, "error");
        return;
    }

    if (!data) {
        toast("Belum ada foto bukti untuk absensi ini.", "info");
        return;
    }

    const { data: signed, error: signError } = await sb
        .storage
        .from("attendance-evidence")
        .createSignedUrl(data.storage_path, 300);

    if (signError) {
        toast(signError.message, "error");
        return;
    }

    $("modal-root").innerHTML =
        `<div class="evidence-modal-backdrop">
            <section class="evidence-modal">
                <button class="icon-btn evidence-close" id="evidence-close">Tutup</button>

                <h3>Bukti Pendukung Absensi</h3>

                <p><b>Nama:</b> ${safe(row?.profiles?.full_name || "Nama belum diatur")}</p>
                <p><b>Kelas:</b> ${safe(row?.profiles?.classes?.name || "-")}</p>
                <p><b>Sholat:</b> ${safe(row?.prayer_name || "-")}</p>
                <p><b>Tanggal:</b> ${row?.attendance_date ? fmtDate(row.attendance_date) : "-"}</p>

                <img src="${signed.signedUrl}" alt="Foto bukti murid">

                <p><b>Wilayah:</b> ${safe(data.region || "Lokasi tidak dibagikan")}</p>

                <p>
                    <b>Waktu unggah:</b>
                    ${new Date(data.created_at).toLocaleString("id-ID", {
                        timeZone: "Asia/Jakarta"
                    })} WIB
                </p>

                <small>
                    Foto merupakan lampiran pendukung, bukan verifikasi otomatis pelaksanaan sholat.
                </small>
            </section>
        </div>`;

    $("evidence-close").onclick = () => {
        $("modal-root").innerHTML = "";
    };
}

let pendingAttendanceId = null;
let selectedEvidenceFile = null;

async function stopScanner() {
    if (scanner) {
        try {
            await scanner.stop();
        } catch {}

        scanner = null;
    }
}

async function validateScannedQR(token) {
    const { data, error } = await sb.functions.invoke("scan-attendance", {
        body: { token }
    });

    if (error) {
        let message = error.message;

        try {
            const body = await error.context.json();
            message = body.error || body.message || message;
        } catch {}

        throw new Error(message);
    }

    pendingAttendanceId = data?.api_version >= 2 && typeof data.attendance_id === "string"
        ? data.attendance_id
        : (typeof data?.attendance_id === "string" ? data.attendance_id : null);

    if (!pendingAttendanceId) {
        throw new Error(
            "QR tervalidasi, tetapi Edge Function belum diperbarui. Deploy ulang scan-attendance."
        );
    }

    $("evidence-step").classList.remove("hidden");

    $("scan-result").textContent =
        data.message || "QR valid. Silakan lampirkan foto pendukung.";

    toast("QR valid. Lanjutkan dengan foto pendukung.");
}

function renderEvidencePreview(file) {
    selectedEvidenceFile = file;

    const preview = $("evidence-preview");

    if (!file) {
        preview.innerHTML = "";
        return;
    }

    const url = URL.createObjectURL(file);

    preview.innerHTML =
        `<img src="${url}" alt="Pratinjau foto bukti">
        <div>
            <b>${safe(file.name)}</b>
            <small>${(file.size / 1024 / 1024).toFixed(2)} MB</small>
        </div>`;
}

async function loadScan() {
    if (profile.role !== "siswa") return;

    pendingAttendanceId = null;
    selectedEvidenceFile = null;

    $("view-scan").innerHTML =
        heading(
            "Scan QR Absensi",
            "Pindai QR guru, kemudian lampirkan foto pendukung."
        ) +
        `<section class="panel scan-box">
            <div class="scan-steps">
                <span class="step-active">1. Scan QR</span>
                <span>2. Foto bukti</span>
                <span>3. Kirim</span>
            </div>

            <div class="status-note info">
                Foto merupakan lampiran pendukung. Kehadiran tetap divalidasi melalui QR aktif dari guru.
            </div>

            <div class="scan-frame">
                <div id="reader"></div>
            </div>

            <div class="form-actions scan-actions">
                <button class="btn btn-primary" id="scan-start">Mulai Kamera QR</button>
                <button class="btn btn-outline" id="scan-stop">Hentikan Kamera</button>
            </div>

            <p id="scan-result" class="muted" aria-live="polite"></p>

            <section id="evidence-step" class="evidence-step hidden">
                <div class="evidence-title">
                    <h3>Foto Pendukung Keikutsertaan</h3>
                    <p>Ambil foto atau pilih dari galeri. Maksimal 5 MB.</p>
                </div>

                <div class="evidence-picker">
                    <label class="btn btn-outline" for="evidence-camera">Ambil Foto</label>
                    <input id="evidence-camera" type="file" accept="image/jpeg,image/png,image/webp" capture="environment" hidden>

                    <label class="btn btn-outline" for="evidence-gallery">Pilih dari Galeri</label>
                    <input id="evidence-gallery" type="file" accept="image/jpeg,image/png,image/webp" hidden>
                </div>

                <div id="evidence-preview" class="evidence-preview"></div>

                <div class="location-choice">
                    <label>
                        <input type="checkbox" id="share-location">
                        Sertakan lokasi perangkat (opsional)
                    </label>

                    <small>
                        Lokasi hanya dibagikan jika kamu memberi izin. Jika ditolak, absensi tetap dapat dikirim.
                    </small>
                </div>

                <div class="form-actions">
                    <button class="btn btn-primary" id="send-evidence" disabled>Kirim Bukti</button>
                    <button class="btn btn-outline" id="clear-evidence" type="button">Hapus Foto</button>
                </div>
            </section>
        </section>`;

    const choose = el => {
        el.onchange = () => {
            const file = el.files?.[0];

            if (!file) return;

            if (!["image/jpeg", "image/png", "image/webp"].includes(file.type)) {
                toast("Format foto harus JPG, PNG, atau WEBP.", "error");
                el.value = "";
                return;
            }

            if (file.size > 5 * 1024 * 1024) {
                toast("Ukuran foto maksimal 5 MB.", "error");
                el.value = "";
                return;
            }

            renderEvidencePreview(file);

            $("send-evidence").disabled = false;
        };
    };

    choose($("evidence-camera"));
    choose($("evidence-gallery"));

    $("scan-start").onclick = async () => {
        try {
            await stopScanner();

            scanner = new Html5Qrcode("reader");

            await scanner.start(
                { facingMode: "environment" },
                {
                    fps: 10,
                    qrbox: {
                        width: 230,
                        height: 230
                    }
                },
                async decoded => {
                    await stopScanner();

                    try {
                        await validateScannedQR(decoded);
                    } catch (e) {
                        $("scan-result").textContent = e.message;
                        toast(e.message, "error");
                    }
                },
                () => {}
            );

            $("scan-result").textContent =
                "Kamera aktif. Arahkan ke QR guru.";
        } catch (e) {
            $("scan-result").textContent = e.message;
            toast(e.message, "error");
        }
    };

    $("scan-stop").onclick = stopScanner;

    $("clear-evidence").onclick = () => {
        selectedEvidenceFile = null;

        $("evidence-camera").value = "";
        $("evidence-gallery").value = "";

        renderEvidencePreview(null);

        $("send-evidence").disabled = true;
    };

    $("send-evidence").onclick = async () => {
        if (!pendingAttendanceId || !selectedEvidenceFile) return;

        const btn = $("send-evidence");

        btn.disabled = true;
        btn.textContent = "Mengunggah...";

        try {
            let loc = {};

            if ($("share-location").checked && navigator.geolocation) {
                try {
                    const pos = await new Promise((resolve, reject) =>
                        navigator.geolocation.getCurrentPosition(
                            resolve,
                            reject,
                            {
                                enableHighAccuracy: false,
                                timeout: 9000
                            }
                        )
                    );

                    loc.latitude = pos.coords.latitude;
                    loc.longitude = pos.coords.longitude;

                    try {
                        const res = await fetch(
                            `https://nominatim.openstreetmap.org/reverse?format=jsonv2&lat=${loc.latitude}&lon=${loc.longitude}`
                        );

                        if (res.ok) {
                            const g = await res.json();

                            loc.region = [
                                g.address?.suburb,
                                g.address?.city_district,
                                g.address?.city || g.address?.town || g.address?.county,
                                g.address?.state
                            ].filter(Boolean).join(", ");
                        }
                    } catch {}
                } catch {
                    toast(
                        "Izin lokasi tidak diberikan. Bukti tetap dikirim tanpa lokasi.",
                        "info"
                    );
                }
            }

            const ext = selectedEvidenceFile.type === "image/png"
                ? "png"
                : selectedEvidenceFile.type === "image/webp"
                    ? "webp"
                    : "jpg";

            const path = `${currentUser.id}/${pendingAttendanceId}.${ext}`;

            const { error: upErr } = await sb.storage
                .from("attendance-evidence")
                .upload(path, selectedEvidenceFile, {
                    upsert: false,
                    contentType: selectedEvidenceFile.type
                });

            if (upErr) throw upErr;

            const { error: metaErr } = await sb
                .from("attendance_evidence")
                .insert({
                    attendance_id: pendingAttendanceId,
                    student_id: currentUser.id,
                    storage_path: path,
                    latitude: loc.latitude ?? null,
                    longitude: loc.longitude ?? null,
                    region: loc.region || null
                });

            if (metaErr) {
                await sb.storage.from("attendance-evidence").remove([path]);
                throw metaErr;
            }

            $("scan-result").textContent =
                "Absensi dan foto pendukung berhasil dikirim.";

            $("evidence-step").classList.add("hidden");

            toast("Bukti absensi berhasil dikirim.");

            pendingAttendanceId = null;
            selectedEvidenceFile = null;

        } catch (e) {
            toast(
                "Gagal mengirim bukti: " + (e.message || "Coba lagi."),
                "error"
            );

            btn.disabled = false;
        } finally {
            btn.textContent = "Kirim Bukti";
        }
    };
}

async function loadHistory() {
    const { data, error } = await sb
        .from("attendance")
        .select("attendance_date,prayer_name,status,created_at")
        .eq("student_id", currentUser.id)
        .order("attendance_date", { ascending: false });

    if (error) {
        toast(error.message, "error");
        return;
    }

    $("view-history").innerHTML =
        heading(
            "Riwayat Absensi",
            "Catatan kehadiran sholat yang tercatat pada akun kamu."
        ) +
        panel(
            "Riwayat Saya",
            `<div class="table-wrap">
                <table>
                    <thead>
                        <tr>
                            <th>Tanggal</th>
                            <th>Sholat</th>
                            <th>Status</th>
                            <th>Waktu Catat</th>
                        </tr>
                    </thead>

                    <tbody>
                        ${(data || []).map(r =>
                            `<tr>
                                <td>${fmtDate(r.attendance_date)}</td>
                                <td>${safe(r.prayer_name)}</td>
                                <td>${statusBadge(r.status)}</td>
                                <td>${new Date(r.created_at).toLocaleTimeString("id-ID", {
                                    hour: "2-digit",
                                    minute: "2-digit"
                                })}</td>
                            </tr>`
                        ).join("") || `<tr><td colspan="4">${empty("Belum ada riwayat absensi.")}</td></tr>`}
                    </tbody>
                </table>
            </div>`
        );
}

async function enterApp() {
    notificationItems = [];

    updateNotificationBadge();
    showApp();

    $("top-name").textContent = profile.full_name || "Nama belum diatur";

    $("top-role").textContent = profile.role === "admin"
        ? "Guru / Administrator"
        : `Murid · NIS ${profile.nis || "-"}`;

    $("top-avatar").outerHTML = wibAvatar(
        profile.full_name,
        profile.avatar_url,
        "avatar"
    );

    $("app-shell").classList.toggle(
        "student-mode",
        profile.role === "siswa"
    );

    renderNav();
    navigate("dashboard");

    updateNetworkStatus();
    if (navigator.onLine) {
        sb.from("prayer_schedules").select("name,prayer_time,is_visible").eq("is_visible", true)
            .then(({ data, error }) => { if (!error && Array.isArray(data)) { try { localStorage.setItem(localKey("prayer-schedule-cache"), JSON.stringify(data)); } catch {} } });
    }
    startPrayerReminderMonitor();
    startServerNotificationMonitor();
}

// --- Enhanced experience: profile photo, prayer reminders, dashboards and PWA ---

let deferredInstallPrompt = null;
let reminderTimer = null;
let serverNotificationTimer = null;
let dashboardClockTimer = null;
let notificationItems = [];

const PRAYER_NAMES = [
    "Subuh",
    "Dzuhur",
    "Ashar",
    "Maghrib",
    "Isya"
];

const localKey = key =>
    `eabsensi:${currentUser?.id || "guest"}:${key}`;

const wibParts = () => {
    const parts = new Intl.DateTimeFormat("en-GB", {
        timeZone: "Asia/Jakarta",
        hour: "2-digit",
        minute: "2-digit",
        second: "2-digit",
        hourCycle: "h23"
    }).formatToParts(new Date());

    return Object.fromEntries(parts.map(x => [x.type, x.value]));
};

const wibGreeting = () => {
    const h = Number(wibParts().hour);

    return h < 11
        ? "Selamat Pagi"
        : h < 15
            ? "Selamat Siang"
            : h < 18
                ? "Selamat Sore"
                : "Selamat Malam";
};

const wibDateText = () =>
    new Intl.DateTimeFormat("id-ID", {
        timeZone: "Asia/Jakarta",
        weekday: "long",
        day: "numeric",
        month: "long",
        year: "numeric"
    }).format(new Date());

// Potong foto ke rasio potret 2:3 (600x900) agar tampilan profil seragam.
// Titik fokus vertikal 20% dari atas supaya wajah tidak terpotong.
function cropPortrait(file, w = 600, h = 900) {
    return new Promise((resolve, reject) => {
        const url = URL.createObjectURL(file);
        const img = new Image();

        img.onload = () => {
            URL.revokeObjectURL(url);

            const target = 2 / 3;
            const ratio = img.naturalWidth / img.naturalHeight;
            let sx = 0, sy = 0, sw = img.naturalWidth, sh = img.naturalHeight;

            if (ratio > target) {
                sw = sh * target;
                sx = (img.naturalWidth - sw) / 2;
            } else {
                sh = sw / target;
                sy = (img.naturalHeight - sh) * 0.2;
            }

            const canvas = document.createElement("canvas");
            canvas.width = w;
            canvas.height = h;

            const ctx = canvas.getContext("2d");
            ctx.imageSmoothingQuality = "high";
            ctx.drawImage(img, sx, sy, sw, sh, 0, 0, w, h);

            canvas.toBlob(
                blob => blob ? resolve(blob) : reject(new Error("Foto gagal diproses.")),
                "image/webp",
                0.88
            );
        };

        img.onerror = () => {
            URL.revokeObjectURL(url);
            reject(new Error("Foto tidak dapat dibaca."));
        };

        img.src = url;
    });
}

const wibAvatar = (name, url, cls = "avatar") =>
    url
        ? `<img class="${cls} image-avatar" src="${safe(url)}" alt="Foto profil">`
        : `<div class="${cls}">${safe((name || "U").trim().charAt(0).toUpperCase() || "U")}</div>`;

function addNotice(title, message, type = "info") {
    notificationItems.unshift({
        title,
        message,
        type,
        time: new Date()
    });

    notificationItems = notificationItems.slice(0, 12);

    updateNotificationBadge();
}

function updateNotificationBadge() {
    const b = $("notification-count");

    if (!b) return;

    b.textContent = notificationItems.length;
    b.classList.toggle("hidden", !notificationItems.length);
}

function renderNotifications() {
    const old = document.getElementById("notification-popover");

    if (old) {
        old.remove();
        return;
    }

    const box = document.createElement("div");

    box.id = "notification-popover";
    box.className = "notification-popover";

    box.innerHTML =
        `<div class="notification-head">
            <div>
                <b>Notifikasi</b>
                <small>Informasi dan pengingat sholat</small>
            </div>

            <button type="button" class="icon-btn" id="notification-close" aria-label="Tutup">
                Tutup
            </button>
        </div>

        <div class="notification-list">
            ${notificationItems.map(n =>
                `<article class="notification-item">
                    <span class="notification-dot ${safe(n.type)}"></span>

                    <div>
                        <b>${safe(n.title)}</b>
                        <p>${safe(n.message)}</p>
                        <small>${(n.time instanceof Date ? n.time : new Date(n.time)).toLocaleTimeString("id-ID", {
                            hour: "2-digit",
                            minute: "2-digit"
                        })}</small>
                    </div>
                </article>`
            ).join("") || `<div class="empty-state">Belum ada notifikasi baru.</div>`}
        </div>`;

    $("app-shell").append(box);

    $("notification-close").onclick = () => box.remove();

    // Tandai notifikasi server sebagai sudah dibaca saat pusat notifikasi dibuka.
    const unreadIds = notificationItems
        .filter(n => n.id && !n.is_read)
        .map(n => n.id);
    if (unreadIds.length && currentUser) {
        sb.from("notifications")
            .update({ is_read: true })
            .in("id", unreadIds)
            .eq("recipient_id", currentUser.id)
            .then(({ error }) => {
                if (error) console.warn("Tidak dapat memperbarui status notifikasi:", error.message);
                else {
                    notificationItems = notificationItems.map(n =>
                        unreadIds.includes(n.id) ? { ...n, is_read: true } : n
                    );
                    updateNotificationBadge();
                }
            });
    }
}

async function loadServerNotifications(showToastForNew = true) {
    if (!currentUser || !sb) return;

    const { data, error } = await sb
        .from("notifications")
        .select("id,title,message,type,is_read,created_at")
        .eq("recipient_id", currentUser.id)
        .eq("is_read", false)
        .order("created_at", { ascending: false })
        .limit(20);

    if (error) {
        // Tabel tersedia setelah migrasi 004 dijalankan.
        console.warn("Notifikasi server belum dapat dimuat:", error.message);
        return;
    }

    const known = new Set(notificationItems.map(n => n.id).filter(Boolean));
    const incoming = (data || []).filter(n => !known.has(n.id));

    for (const n of incoming.reverse()) {
        notificationItems.unshift({
            id: n.id,
            title: n.title,
            message: n.message,
            type: n.type || "info",
            is_read: n.is_read,
            time: new Date(n.created_at)
        });

        if (showToastForNew) {
            toast(sapa(`${n.title}: ${n.message}`), "info");
            if ("Notification" in window && Notification.permission === "granted") {
                try {
                    new Notification(n.title, {
                        body: sapa(n.message),
                        icon: "assets/icons/icon-192.png",
                        tag: `server-notice-${n.id}`
                    });
                } catch (err) {
                    console.warn("Notifikasi browser tidak tersedia:", err);
                }
            }
        }
    }

    notificationItems = notificationItems.slice(0, 30);
    updateNotificationBadge();
}

function startServerNotificationMonitor() {
    if (serverNotificationTimer) clearInterval(serverNotificationTimer);
    if (!currentUser) return;

    loadServerNotifications(false);
    serverNotificationTimer = setInterval(() => loadServerNotifications(true), 30000);
}

async function refreshTopProfile() {
    if (!profile) return;

    const { data } = await sb
        .from("profiles")
        .select("avatar_url")
        .eq("id", currentUser.id)
        .maybeSingle();

    if (data?.avatar_url) {
        profile.avatar_url = data.avatar_url;
    }

    $("top-user").innerHTML =
        `${wibAvatar(profile.full_name, profile.avatar_url, "avatar")}
        <div>
            <b id="top-name">${safe(profile.full_name || "Pengguna")}</b>
            <small id="top-role">
                ${profile.role === "admin"
                    ? "Guru / Administrator"
                    : `Murid · NIS ${profile.nis || "-"}`}
            </small>
        </div>`;
}

async function loadDashboard() {
    const admin = profile.role === "admin";
    const greeting = wibGreeting();

    if (admin) {
        const [
            studentRes,
            attendanceRes,
            sessionRes,
            recentRes
        ] = await Promise.all([
            sb.from("profiles")
                .select("id", { count: "exact", head: true })
                .eq("role", "siswa"),

            sb.from("attendance")
                .select("id,status,student_id,prayer_name,created_at,profiles(full_name,nis,classes(name))")
                .eq("attendance_date", today()),

            sb.from("attendance_sessions")
                .select("id,prayer_name,expires_at")
                .eq("session_date", today())
                .eq("is_active", true)
                .gt("expires_at", new Date().toISOString()),

            sb.from("attendance")
                .select("id,status,prayer_name,created_at,profiles(full_name,nis)")
                .order("created_at", { ascending: false })
                .limit(7)
        ]);

        [studentRes, attendanceRes, sessionRes, recentRes].forEach(r => {
            if (r.error) console.warn(r.error);
        });

        const students = studentRes.count || 0;
        const rows = attendanceRes.data || [];
        const sessions = sessionRes.data || [];
        const recent = recentRes.data || [];

        const hadirIds = new Set(
            rows.filter(r => r.status === "Hadir").map(r => r.student_id)
        );

        const hadir = hadirIds.size;
        const belum = Math.max(0, students - hadir);

        const prayerCounts = PRAYER_NAMES.map(n => ({
            name: n,
            count: rows.filter(r => r.prayer_name === n && r.status === "Hadir").length
        }));

        const maxCount = Math.max(1, ...prayerCounts.map(x => x.count));

        const activity = recent.map(r =>
            `<tr>
                <td>${safe(r.profiles?.full_name || "Pengguna")}</td>
                <td>${safe(r.prayer_name)}</td>
                <td>${statusBadge(r.status)}</td>
                <td>${new Date(r.created_at).toLocaleTimeString("id-ID", {
                    timeZone: "Asia/Jakarta",
                    hour: "2-digit",
                    minute: "2-digit"
                })}</td>
            </tr>`
        ).join("");

        $("view-dashboard").innerHTML =
            `<div class="welcome-banner">
                <div>
                    <span class="eyebrow">PANEL PENGELOLA SEKOLAH</span>

                    <h2>${greeting}, ${safe(profile.full_name || "Guru")}!</h2>

                    <p>
                        Selamat datang kembali di E-Absensi Sholat.<br>
                        Pantau kegiatan dan kehadiran siswa hari ini.
                    </p>

                    <div class="welcome-meta">${wibDateText()}</div>
                </div>

                ${wibAvatar(profile.full_name, profile.avatar_url, "welcome-avatar")}
            </div>

            <div class="stats-grid">
                <div class="stat-card">
                    <div class="stat-icon blue">
                        <svg viewBox="0 0 24 24">
                            <path d="M16 20v-1.5a4 4 0 0 0-4-4H6a4 4 0 0 0-4 4V20M9 11a4 4 0 1 0 0-8 4 4 0 0 0 0 8ZM16 3.2a4 4 0 0 1 0 7.6M22 20v-1.5a4 4 0 0 0-3-3.87"/>
                        </svg>
                    </div>

                    <div>
                        <small>Total Murid</small>
                        <strong>${students}</strong>
                    </div>
                </div>

                <div class="stat-card">
                    <div class="stat-icon">
                        <svg viewBox="0 0 24 24">
                            <path d="m5 12 4 4L19 6"/>
                        </svg>
                    </div>

                    <div>
                        <small>Murid Hadir</small>
                        <strong>${hadir}</strong>
                    </div>
                </div>

                <div class="stat-card">
                    <div class="stat-icon gold">
                        <svg viewBox="0 0 24 24">
                            <rect x="4" y="4" width="16" height="16" rx="2"/>
                            <path d="M8 8h8v8H8z"/>
                        </svg>
                    </div>

                    <div>
                        <small>Sesi QR Aktif</small>
                        <strong>${sessions.length}</strong>
                    </div>
                </div>

                <div class="stat-card">
                    <div class="stat-icon red">
                        <svg viewBox="0 0 24 24">
                            <circle cx="12" cy="12" r="9"/>
                            <path d="M12 7v5l3 2"/>
                        </svg>
                    </div>

                    <div>
                        <small>Belum Hadir</small>
                        <strong>${belum}</strong>
                    </div>
                </div>
            </div>

            <div class="dashboard-columns">
                ${panel(
                    "Statistik Kehadiran",
                    `<div class="chart-bars">
                        ${prayerCounts.map(x =>
                            `<div class="chart-row">
                                <span>${x.name}</span>
                                <div class="chart-track">
                                    <i style="width:${Math.round(x.count / maxCount * 100)}%"></i>
                                </div>
                                <b>${x.count}</b>
                            </div>`
                        ).join("")}
                    </div>

                    <p class="chart-caption">
                        Jumlah catatan berstatus hadir per waktu sholat hari ini.
                    </p>`
                )}

                ${panel(
                    "Ringkasan Hari Ini",
                    `<div class="summary-ring" style="--pct:${students ? Math.min(100, Math.round(hadir / students * 100)) : 0}%">
                        <strong>${students ? Math.round(hadir / students * 100) : 0}%</strong>
                        <small>Persentase murid hadir</small>
                    </div>

                    <div class="summary-line">
                        <span>Hadir</span>
                        <b>${hadir}</b>
                    </div>

                    <div class="summary-line">
                        <span>Belum hadir</span>
                        <b>${belum}</b>
                    </div>

                    <div class="summary-line">
                        <span>QR aktif</span>
                        <b>${sessions.length}</b>
                    </div>

                    <div class="toolbar dashboard-actions">
                        <button class="btn btn-primary" onclick="navigate('qr')">
                            Buat QR Absensi
                        </button>

                        <button class="btn btn-outline" onclick="navigate('reports')">
                            Lihat Laporan
                        </button>
                    </div>`
                )}
            </div>

            ${panel(
                "Aktivitas Absensi Terbaru",
                `<div class="table-wrap">
                    <table>
                        <thead>
                            <tr>
                                <th>Nama Murid</th>
                                <th>Sholat</th>
                                <th>Status</th>
                                <th>Waktu</th>
                            </tr>
                        </thead>

                        <tbody>
                            ${activity || `<tr><td colspan="4">${empty("Belum ada aktivitas absensi.")}</td></tr>`}
                        </tbody>
                    </table>
                </div>`
            )}

            <div class="status-note info">
                Data dashboard ditampilkan dari database Supabase. Perhitungan kehadiran
                menggunakan murid unik yang memiliki status Hadir hari ini.
            </div>`;

    } else {
        const [
            scheduleRes,
            recordsRes,
            sessionsRes
        ] = await Promise.all([
            sb.from("prayer_schedules")
                .select("name,prayer_time,sort_order,is_visible")
                .eq("is_visible", true)
                .order("sort_order"),

            sb.from("attendance")
                .select("id,status,attendance_date,prayer_name,created_at")
                .eq("student_id", currentUser.id)
                .order("attendance_date", { ascending: false })
                .limit(1000),

            sb.from("attendance_sessions")
                .select("id,prayer_name,expires_at")
                .eq("session_date", today())
                .eq("is_active", true)
                .gt("expires_at", new Date().toISOString())
        ]);

        if (scheduleRes.error) {
            toast("Jadwal sholat: " + scheduleRes.error.message, "error");
        }

        if (recordsRes.error) {
            toast("Riwayat absensi: " + recordsRes.error.message, "error");
        }

        const schedules = scheduleRes.data || [];
        const records = recordsRes.data || [];
        const sessions = sessionsRes.data || [];

        const todayRows = records.filter(r => r.attendance_date === today());

        const doneNames = new Set(todayRows.map(r => r.prayer_name));

        const now = wibParts();

        const nowMinutes = Number(now.hour) * 60 + Number(now.minute);

        const timedSchedules = schedules.map(p => ({
            ...p,
            mins: Number(fmtTime(p.prayer_time).slice(0, 2)) * 60 +
                Number(fmtTime(p.prayer_time).slice(3, 5))
        }));

        const next = timedSchedules.find(p => p.mins > nowMinutes) ||
            (timedSchedules.length
                ? {
                    ...timedSchedules[0],
                    mins: timedSchedules[0].mins + 1440
                }
                : null);

        const total = records.length;

        const attended = records.filter(r => r.status === "Hadir").length;

        const pct = total ? Math.round(attended / total * 100) : 0;

        const sessionNames = new Set(sessions.map(x => x.prayer_name));

        const cards = schedules.map(p => {
            const done = doneNames.has(p.name);
            const open = sessionNames.has(p.name);

            const passed =
                Number(fmtTime(p.prayer_time).slice(0, 2)) * 60 +
                Number(fmtTime(p.prayer_time).slice(3, 5)) < nowMinutes;

            return `<div class="prayer-card ${done ? "is-done" : ""}">
                <div class="prayer-symbol">
                    <svg viewBox="0 0 24 24">
                        <path d="M19 14.5A8 8 0 0 1 9.5 5 8.5 8.5 0 1 0 19 14.5Z"/>
                    </svg>
                </div>

                <b>${safe(p.name)}</b>
                <strong>${fmtTime(p.prayer_time)}</strong>

                <small>
                    ${done
                        ? "Sudah absen"
                        : open
                            ? "Sesi QR dibuka"
                            : passed
                                ? "Belum tercatat"
                                : "Jadwal sholat"}
                </small>
            </div>`;
        }).join("");

        const recent = records.slice(0, 5).map(r =>
            `<tr>
                <td>${fmtDate(r.attendance_date)}</td>
                <td>${safe(r.prayer_name)}</td>
                <td>${statusBadge(r.status)}</td>
            </tr>`
        ).join("");

        const nextCard = next
            ? `<div class="next-prayer-card">
                <div>
                    <small>WAKTU SHOLAT BERIKUTNYA</small>
                    <h3>${safe(next.name)}</h3>
                    <strong>${fmtTime(next.prayer_time)}</strong>
                    <p id="prayer-countdown">Menghitung waktu...</p>
                </div>

                <div class="next-prayer-symbol">
                    <svg viewBox="0 0 24 24">
                        <circle cx="12" cy="12" r="4"/>
                        <path d="M12 2v2m0 16v2M4.93 4.93l1.42 1.42m11.3 11.3 1.42 1.42M2 12h2m16 0h2M4.93 19.07l1.42-1.42m11.3-11.3 1.42-1.42"/>
                    </svg>
                </div>
            </div>`
            : `<div class="next-prayer-card">
                <div>
                    <small>JADWAL SHOLAT</small>
                    <h3>Seluruh jadwal hari ini telah terlewati</h3>
                    <p>Periksa kembali jadwal esok hari.</p>
                </div>
            </div>`;

        $("view-dashboard").innerHTML =
            `<div class="welcome-banner">
                <div>
                    <span class="eyebrow">SMK NU ENTREPRENEUR 01 LEBAKSIU</span>

                    <h2>${greeting}, ${safe(profile.full_name || "Murid")}!</h2>

                    <p>
                        Selamat datang kembali di E-Absensi Sholat.<br>
                        Semoga hari ini penuh keberkahan.
                    </p>

                    <div class="welcome-meta">
                        <span>${wibDateText()}</span>
                        <span id="live-clock">${now.hour}:${now.minute}:${now.second} WIB</span>
                    </div>

                    <div class="student-identity">
                        <span>NIS ${safe(profile.nis || "Belum tersedia")}</span>
                        <span>${safe(profile.classes?.name || "Kelas belum diatur")}</span>
                    </div>
                </div>

                ${wibAvatar(profile.full_name, profile.avatar_url, "welcome-avatar")}
            </div>

            <div class="student-scan-cta">
                <div>
                    <b>Sudah siap melakukan absensi?</b>
                    <small>Pindai QR dari guru, lalu kirim foto pendukung keikutsertaan.</small>
                </div>

                <button class="btn btn-primary" onclick="navigate('scan')">
                    Scan QR Sekarang
                </button>
            </div>

            ${nextCard}

            <div class="stats-grid student-stats">
                <div class="stat-card">
                    <div class="stat-icon">
                        <svg viewBox="0 0 24 24">
                            <path d="m5 12 4 4L19 6"/>
                        </svg>
                    </div>

                    <div>
                        <small>Hadir Hari Ini</small>
                        <strong>${todayRows.filter(r => r.status === "Hadir").length}</strong>
                    </div>
                </div>

                <div class="stat-card">
                    <div class="stat-icon blue">
                        <svg viewBox="0 0 24 24">
                            <path d="M4 19V5m0 14h16M8 15l3-4 3 2 5-7"/>
                        </svg>
                    </div>

                    <div>
                        <small>Persentase Kehadiran</small>
                        <strong>${pct}%</strong>
                    </div>
                </div>

                <div class="stat-card">
                    <div class="stat-icon gold">
                        <svg viewBox="0 0 24 24">
                            <rect x="3" y="4" width="18" height="17" rx="2"/>
                            <path d="M16 2v4M8 2v4M3 10h18"/>
                        </svg>
                    </div>

                    <div>
                        <small>Total Catatan</small>
                        <strong>${total}</strong>
                    </div>
                </div>
            </div>

            ${panel(
                "Jadwal Sholat Hari Ini",
                `<div class="prayer-grid">
                    ${cards || empty("Jadwal belum diatur oleh sekolah.")}
                </div>`,
                "Jadwal mengikuti pengaturan guru melalui database sekolah."
            )}

            ${panel(
                "Riwayat Absensi Terbaru",
                `<div class="table-wrap">
                    <table>
                        <thead>
                            <tr>
                                <th>Tanggal</th>
                                <th>Sholat</th>
                                <th>Status</th>
                            </tr>
                        </thead>

                        <tbody>
                            ${recent || `<tr><td colspan="3">${empty("Belum ada riwayat absensi.")}</td></tr>`}
                        </tbody>
                    </table>
                </div>`,
                `<button class="btn btn-outline btn-sm" onclick="navigate('history')">
                    Lihat Semua Riwayat
                </button>`
            )}

            <div class="status-note ${sessions.length ? "warn" : "info"}">
                ${sessions.length
                    ? "Ada sesi QR yang sedang dibuka guru. Silakan lakukan scan sebelum sesi berakhir."
                    : "Belum ada sesi QR yang dibuka guru. Kamu dapat melihat jadwal sholat di halaman ini."}
            </div>`;

        startStudentDashboardClock(next);
    }
}

function startStudentDashboardClock(next) {
    if (dashboardClockTimer) clearInterval(dashboardClockTimer);

    if (!next) return;

    const update = () => {
        const p = wibParts();

        const nowM = Number(p.hour) * 60 + Number(p.minute);
        const sec = Number(p.second);
        const target = next.mins;

        let remain = Math.max(0, (target - nowM) * 60 - sec);

        const h = Math.floor(remain / 3600);
        const m = Math.floor(remain % 3600 / 60);
        const s = remain % 60;

        const el = $("prayer-countdown");

        if (el) {
            el.textContent = `${h} jam ${m} menit ${s} detik lagi`;
        }

        const clock = $("live-clock");

        if (clock) {
            clock.textContent = `${p.hour}:${p.minute}:${p.second} WIB`;
        }
    };

    update();

    dashboardClockTimer = setInterval(update, 1000);
}

async function loadProfile() {
    const role = profile.role === "admin" ? "Guru / Admin" : "Murid";

    const nisRow = profile.role === "siswa"
        ? `<div class="form-field">
                <label>NIS</label>
                <input value="${safe(profile.nis || "-")}" disabled>
            </div>

            <div class="form-field">
                <label>Kelas</label>
                <input value="${safe(profile.classes?.name || "-")}" disabled>
            </div>`
        : "";

    const notificationEnabled =
        localStorage.getItem(localKey("reminders-enabled")) ??
        String(profile.reminder_enabled !== false);

    const reminderMinutes =
        localStorage.getItem(localKey("reminder-minutes")) ||
        String(profile.reminder_minutes || 5);

    $("view-profile").innerHTML =
        heading(
            "Profil Akun",
            "Kelola informasi profil, pengingat, dan pemasangan aplikasi."
        ) +
        `<section class="panel">
            <div class="profile-hero">
                ${wibAvatar(profile.full_name, profile.avatar_url, "profile-avatar image-avatar-wrap")}

                <div class="profile-identity">
                    <span class="badge">${role}</span>
                    <h2>${safe(profile.full_name || "Pengguna")}</h2>
                    <p>
                        ${safe(profile.role === "admin"
                            ? "Pengelola E-Absensi Sholat"
                            : "Peserta E-Absensi Sholat")}
                    </p>
                </div>

                <button class="btn btn-outline" id="choose-avatar">
                    Edit Foto Profil
                </button>
            </div>

            <input id="avatar-file" type="file" accept="image/png,image/jpeg,image/webp" hidden>

            <div id="avatar-preview-wrap" class="avatar-preview-wrap hidden">
                <img id="avatar-preview" alt="Pratinjau foto profil">

                <div class="form-actions">
                    <button class="btn btn-primary" id="save-avatar">Simpan Foto</button>
                    <button class="btn btn-outline" id="cancel-avatar">Batal</button>
                </div>

                <p class="avatar-hint">Foto otomatis dipotong menjadi potret 2×3. Gunakan foto dengan wajah di bagian tengah-atas.</p>
            </div>

            <div class="profile-fields">
                <form id="profile-bio-form" class="profile-bio-form">
                <div class="form-grid">
                    <div class="form-field">
                        <label>Nama lengkap${profile.role === "admin" ? " & gelar" : ""}</label>
                        <input id="bio-name" value="${safe(profile.full_name || "")}" required>
                    </div>
                    ${profile.role === "siswa" ? "" : `<div class="form-field"><label>NIP / NUPTK</label><input id="bio-nip" value="${safe(profile.nip_nuptk || "")}"></div><div class="form-field"><label>Jabatan / Wali Kelas</label><input id="bio-position" value="${safe(profile.position || "")}"></div>`}
                    <div class="form-field"><label>Nomor WhatsApp / HP</label><input id="bio-phone" value="${safe(profile.phone || "")}"></div>
                    ${profile.role === "siswa" ? `<div class="form-field"><label>Alamat</label><input id="bio-address" value="${safe(profile.address || "")}"></div>` : ""}
                    <div class="form-field"><label>Tentang Saya</label><textarea id="bio-about" rows="3">${safe(profile.about_me || "")}</textarea></div>
                </div>
                <button class="btn btn-primary" type="submit">Simpan Perubahan Profil</button>
                </form>
                <div class="form-field">
                    <label>Jenis akun</label>
                    <input value="${role}" disabled>
                </div>

                ${nisRow}
            </div>

            <div class="profile-tools">
                <div class="theme-row">
                    <div>
                        <b>Tampilan Aplikasi</b>
                        <small>Pilih tema sesuai kenyamanan perangkat.</small>
                    </div>

                    <select id="theme-mode" class="field-control">
                        <option value="system">System Mode</option>
                        <option value="light">Light Mode</option>
                        <option value="dark">Dark Mode</option>
                    </select>
                </div>

                <div class="profile-tool-head">
                    <div>
                        <b>Pengingat Waktu Sholat</b>
                        <p>Pengingat berjalan saat aplikasi atau halaman tetap terbuka.</p>
                    </div>

                    <label class="switch">
                        <input type="checkbox" id="reminders-enabled" ${notificationEnabled !== "false" ? "checked" : ""}>
                        <span></span>
                    </label>
                </div>

                <div class="form-field reminder-select">
                    <label>Ingatkan sebelum waktu sholat</label>

                    <select id="reminder-minutes" class="field-control">
                        <option value="5" ${reminderMinutes === "5" ? "selected" : ""}>
                            5 menit sebelumnya
                        </option>

                        <option value="10" ${reminderMinutes === "10" ? "selected" : ""}>
                            10 menit sebelumnya
                        </option>
                    </select>
                </div>

                <div class="form-actions">
                    <button class="btn btn-outline btn-sm" id="enable-browser-notifications">
                        Aktifkan Notifikasi Browser
                    </button>

                    <button class="btn btn-outline btn-sm" id="clear-avatar" ${profile.avatar_url ? "" : "disabled"}>
                        Hapus Foto Profil
                    </button>
                </div>

                <p class="muted" id="notification-permission-note">
                    ${"Notification" in window
                        ? `Izin browser: ${Notification.permission}`
                        : "Browser ini belum mendukung notifikasi."}
                </p>
            </div>

            <div class="install-card">
                <div class="install-icon">
                    <svg viewBox="0 0 24 24">
                        <rect x="5" y="2" width="14" height="20" rx="2"/>
                        <path d="M12 17h.01M9 6h6"/>
                    </svg>
                </div>

                <div>
                    <b>Pasang Aplikasi</b>
                    <p>
                        Pasang E-Absensi Sholat di perangkat kamu agar lebih mudah diakses kapan saja.
                    </p>
                    <small id="install-status"></small>
                </div>

                <button class="btn btn-primary" id="install-app">
                    Pasang Aplikasi
                </button>
            </div>

            <div class="profile-bottom">
                <button class="btn btn-danger" id="profile-logout">
                    Keluar dari Akun
                </button>
            </div>
        </section>`;

    $("profile-bio-form").onsubmit = async e => {
        e.preventDefault();
        const updates = {
            full_name: $("bio-name").value.trim(),
            phone: $("bio-phone").value.trim() || null,
            about_me: $("bio-about").value.trim() || null
        };
        if (profile.role === "siswa") updates.address = $("bio-address").value.trim() || null;
        else {
            updates.nip_nuptk = $("bio-nip").value.trim() || null;
            updates.position = $("bio-position").value.trim() || null;
        }
        const { error } = await sb.from("profiles").update(updates).eq("id", currentUser.id);
        if (error) return toast("Gagal menyimpan profil: " + error.message, "error");
        Object.assign(profile, updates);
        $("top-name").textContent = profile.full_name;
        toast("Biodata berhasil diperbarui.");
        loadProfile();
    };

    $("choose-avatar").onclick = () => $("avatar-file").click();

    $("avatar-file").onchange = () => {
        const file = $("avatar-file").files?.[0];

        if (!file) return;

        if (!["image/jpeg", "image/png", "image/webp"].includes(file.type)) {
            toast("Gunakan foto JPG, PNG, atau WebP.", "error");
            return;
        }

        if (file.size > 5 * 1024 * 1024) {
            toast("Ukuran foto maksimal 5 MB.", "error");
            return;
        }

        const reader = new FileReader();

        reader.onload = () => {
            $("avatar-preview").src = reader.result;
            $("avatar-preview-wrap").classList.remove("hidden");
        };

        reader.readAsDataURL(file);
    };

    $("cancel-avatar").onclick = () => {
        $("avatar-file").value = "";
        $("avatar-preview-wrap").classList.add("hidden");
    };

    $("save-avatar").onclick = async () => {
        const file = $("avatar-file").files?.[0];

        if (!file) return;

        const btn = $("save-avatar");

        btn.disabled = true;
        btn.textContent = "Menyimpan...";

        try {
            const photo = await cropPortrait(file);
            const ext = photo.type === "image/webp" ? "webp"
                : photo.type === "image/jpeg" ? "jpg" : "png";
            const path = `${currentUser.id}/avatar.${ext}`;

            const { error: upErr } = await sb.storage
                .from("profile-photos")
                .upload(path, photo, {
                    upsert: true,
                    contentType: photo.type,
                    cacheControl: "3600"
                });

            if (upErr) throw upErr;

            // Bersihkan foto lama berformat lain (mis. avatar.jpg) agar tidak menumpuk.
            try {
                const { data: oldFiles } = await sb.storage
                    .from("profile-photos")
                    .list(currentUser.id);
                const stale = (oldFiles || [])
                    .filter(f => f.name !== `avatar.${ext}`)
                    .map(f => `${currentUser.id}/${f.name}`);
                if (stale.length) {
                    await sb.storage.from("profile-photos").remove(stale);
                }
            } catch (_) { /* tidak kritis */ }

            const { data: publicData } = sb.storage
                .from("profile-photos")
                .getPublicUrl(path);

            const avatarUrl = publicData.publicUrl + `?v=${Date.now()}`;

            const { error: profileErr } = await sb
                .from("profiles")
                .update({ avatar_url: avatarUrl })
                .eq("id", currentUser.id);

            if (profileErr) throw profileErr;

            profile.avatar_url = avatarUrl;

            await refreshTopProfile();

            toast("Foto profil berhasil diperbarui.");

            loadProfile();

        } catch (err) {
            console.error(err);

            toast("Gagal menyimpan foto: " + err.message, "error");

        } finally {
            btn.disabled = false;
            btn.textContent = "Simpan Foto";
        }
    };

    $("clear-avatar").onclick = async () => {
        if (!profile.avatar_url) return;

        try {
            const path = `${currentUser.id}/`;

            const { data: files } = await sb.storage
                .from("profile-photos")
                .list(currentUser.id);

            if (files?.length) {
                const { error } = await sb.storage
                    .from("profile-photos")
                    .remove(files.map(f => `${path}${f.name}`));

                if (error) throw error;
            }

            const { error } = await sb
                .from("profiles")
                .update({ avatar_url: null })
                .eq("id", currentUser.id);

            if (error) throw error;

            profile.avatar_url = null;

            await refreshTopProfile();

            toast("Foto profil dihapus.");

            loadProfile();

        } catch (err) {
            toast("Gagal menghapus foto: " + err.message, "error");
        }
    };

    $("reminders-enabled").onchange = async e => {
        localStorage.setItem(
            localKey("reminders-enabled"),
            String(e.target.checked)
        );

        const { error } = await sb
            .from("profiles")
            .update({ reminder_enabled: e.target.checked })
            .eq("id", currentUser.id);

        if (error) {
            console.warn("Could not persist reminder preference", error);
        }

        toast(
            e.target.checked
                ? "Pengingat diaktifkan."
                : "Pengingat dinonaktifkan."
        );

        startPrayerReminderMonitor();
    };

    $("reminder-minutes").onchange = async e => {
        localStorage.setItem("reminder-minutes", e.target.value);

        const { error } = await sb
            .from("profiles")
            .update({ reminder_minutes: Number(e.target.value) })
            .eq("id", currentUser.id);

        if (error) {
            console.warn("Could not persist reminder preference", error);
        }

        toast("Waktu pengingat diperbarui.");

        startPrayerReminderMonitor();
    };

    $("enable-browser-notifications").onclick = async () => {
        if (!("Notification" in window)) {
            toast("Browser tidak mendukung notifikasi.", "error");
            return;
        }

        const permission = await Notification.requestPermission();

        $("notification-permission-note").textContent =
            `Izin browser: ${permission}`;

        toast(
            permission === "granted"
                ? "Notifikasi browser diizinkan."
                : "Izin notifikasi belum diberikan.",
            permission === "granted" ? "success" : "error"
        );
    };

    $("theme-mode").value =
        localStorage.getItem("eabsensi-theme") || "system";

    $("theme-mode").onchange = e => {
        localStorage.setItem("eabsensi-theme", e.target.value);
        applyTheme();
    };

    $("profile-logout").onclick = logout;

    setupInstallButton();
}

function setupInstallButton() {
    const button = $("install-app");
    const status = $("install-status");

    if (!button) return;

    const standalone =
        window.matchMedia("(display-mode: standalone)").matches ||
        window.navigator.standalone === true;

    const iphone =
        /iphone|ipad|ipod/i.test(navigator.userAgent) ||
        (navigator.platform === "MacIntel" && navigator.maxTouchPoints > 1);

    if (standalone) {
        status.textContent = "Aplikasi sudah terpasang di perangkat ini.";

        button.textContent = "Sudah Terpasang";
        button.disabled = true;

        return;
    }

    if (iphone) {
        status.textContent =
            "Di Safari: tekan tombol Bagikan, lalu pilih Tambahkan ke Layar Utama.";

        button.textContent = "Panduan Instalasi";

        button.onclick = () => toast(
            "Buka menu Bagikan di Safari, lalu pilih Tambahkan ke Layar Utama.",
            "info"
        );

        return;
    }

    if (deferredInstallPrompt) {
        button.disabled = false;

        button.onclick = async () => {
            deferredInstallPrompt.prompt();

            const choice = await deferredInstallPrompt.userChoice;

            if (choice.outcome === "accepted") {
                status.textContent = "Permintaan pemasangan diterima.";
            }

            deferredInstallPrompt = null;
            button.disabled = true;
        };

    } else {
        button.disabled = true;

        status.textContent =
            "Gunakan menu instal di browser jika tersedia. Pastikan situs memakai HTTPS.";
    }
}

window.addEventListener("beforeinstallprompt", e => {
    e.preventDefault();

    deferredInstallPrompt = e;

    if (activeView === "profile") {
        setupInstallButton();
    }
});

window.addEventListener("appinstalled", () => {
    deferredInstallPrompt = null;

    const b = $("install-app");
    const s = $("install-status");

    if (b) {
        b.textContent = "Sudah Terpasang";
        b.disabled = true;
    }

    s && (s.textContent = "Aplikasi berhasil dipasang.");
});

function namaPanggilan() {
    const nama = String(profile?.full_name || "").trim();
    if (!nama || nama === "Nama belum diatur") return "";
    const kata = nama.split(/\s+/);
    const panggil = kata.find(k => !/^(muhammad|mohammad|muhamad|mohamad|moh|muh|mochammad|moch|m|siti)\.?$/i.test(k)) || kata[0];
    return panggil.charAt(0).toUpperCase() + panggil.slice(1).toLowerCase();
}

function sapa(pesan) {
    const nama = namaPanggilan();
    return nama ? `Hai ${nama}! ${pesan}` : pesan;
}

async function checkPrayerReminders() {
    if (
        !currentUser ||
        localStorage.getItem(localKey("reminders-enabled")) === "false"
    ) {
        return;
    }

    let data = null;
    if (navigator.onLine && sb) {
        const result = await sb
            .from("prayer_schedules")
            .select("name,prayer_time,is_visible")
            .eq("is_visible", true);
        if (!result.error && Array.isArray(result.data)) {
            data = result.data;
            try { localStorage.setItem(localKey("prayer-schedule-cache"), JSON.stringify(data)); } catch {}
        }
    }
    if (!data) {
        try {
            const cached = JSON.parse(localStorage.getItem(localKey("prayer-schedule-cache")) || "[]");
            data = Array.isArray(cached) ? cached.filter(x => x.is_visible !== false) : [];
        } catch { data = []; }
    }
    if (!data.length) return;

    const p = wibParts();

    const nowM = Number(p.hour) * 60 + Number(p.minute);
    const date = today();

    const lead = Number(
        localStorage.getItem(localKey("reminder-minutes")) || 5
    );

    for (const item of data) {
        const t = fmtTime(item.prayer_time);

        const m =
            Number(t.slice(0, 2)) * 60 +
            Number(t.slice(3, 5));

        const delta = m - nowM;

        let kind = null;

        if (delta === lead) {
            kind = "before";
        } else if (delta === 0) {
            kind = "now";
        }

        if (!kind) continue;

        const key = `reminded:${date}:${item.name}:${kind}`;

        if (localStorage.getItem(localKey(key))) continue;

        localStorage.setItem(localKey(key), "1");

        const message = sapa(kind === "before"
            ? `Sebentar lagi waktu ${item.name} (${lead} menit lagi).`
            : `Waktu ${item.name} telah tiba. Jangan lupa melaksanakan sholat.`);

        addNotice(`Pengingat ${item.name}`, message, "prayer");

        toast(message, "info");
        showBottomNotice(`Waktu ${item.name}`, message, "prayer");

        if ("Notification" in window && Notification.permission === "granted") {
            try {
                new Notification(`Pengingat ${item.name}`, {
                    body: message,
                    icon: "assets/icons/icon-192.png",
                    tag: `${date}-${item.name}-${kind}`
                });
            } catch (err) {
                console.warn("Browser notification unavailable", err);
            }
        }
    }
}

function startPrayerReminderMonitor() {
    if (reminderTimer) clearInterval(reminderTimer);

    if (!currentUser) return;

    checkPrayerReminders();

    reminderTimer = setInterval(checkPrayerReminders, 20000);
}

function showBottomNotice(title, message, type = "info") {
    const old = document.getElementById("bottom-live-notice");
    if (old) old.remove();
    const el = document.createElement("div");
    el.id = "bottom-live-notice";
    el.className = `bottom-live-notice ${type}`;
    el.innerHTML = `<span class="notice-symbol">${type === "prayer" ? "◷" : "i"}</span><div><b>${safe(title)}</b><p>${safe(message)}</p></div><button type="button" aria-label="Tutup">×</button>`;
    document.body.append(el);
    el.querySelector("button").onclick = () => el.remove();
    window.setTimeout(() => el.remove(), 9000);
}

function updateNetworkStatus() {
    const bar = $("network-status");
    if (!bar) return;
    if (!navigator.onLine) {
        bar.textContent = "Anda sedang offline. Pengingat sholat tetap berjalan menggunakan jadwal terakhir yang tersimpan di perangkat.";
        bar.classList.remove("hidden", "online");
        bar.classList.add("offline");
    } else {
        if (bar.classList.contains("offline")) {
            bar.textContent = "Koneksi kembali. Data aplikasi sedang disinkronkan.";
            bar.classList.remove("hidden", "offline");
            bar.classList.add("online");
            window.setTimeout(() => bar.classList.add("hidden"), 3500);
            if (currentUser && sb) {
                loadServerNotifications(true);
                checkPrayerReminders();
            }
        } else {
            bar.classList.add("hidden");
            bar.classList.remove("online");
        }
    }
}

window.addEventListener("online", updateNetworkStatus);
window.addEventListener("offline", updateNetworkStatus);
document.addEventListener("visibilitychange", () => {
    if (!document.hidden && currentUser) {
        updateNetworkStatus();
        checkPrayerReminders();
        if (navigator.onLine) loadServerNotifications(true);
    }
});

function applyTheme() {
    const mode = localStorage.getItem("eabsensi-theme") || "system";

    const dark =
        mode === "dark" ||
        (
            mode === "system" &&
            window.matchMedia("(prefers-color-scheme: dark)").matches
        );

    document.documentElement.dataset.theme = dark ? "dark" : "light";
}

window.matchMedia?.("(prefers-color-scheme: dark)")
    .addEventListener?.("change", () => {
        if ((localStorage.getItem("eabsensi-theme") || "system") === "system") {
            applyTheme();
        }
    });

// Event Listener

$("notification-bell")?.addEventListener("click", renderNotifications);

document.addEventListener("click", e => {
    const pop = $("notification-popover");

    if (
        pop &&
        !pop.contains(e.target) &&
        !$("notification-bell")?.contains(e.target)
    ) {
        pop.remove();
    }
});

$("login-form").addEventListener("submit", login);

// Toggle Password

$("toggle-password").onclick = () => {
    const password = $("login-password");
    const button = $("toggle-password");
    const icon = $("password-eye-icon");

    const isHidden = password.type === "password";

    password.type = isHidden ? "text" : "password";

    if (isHidden) {
        icon.innerHTML = `
            <path d="M2 12s3.6-7 10-7 10 7 10 7-3.6 7-10 7S2 12 2 12Z"/>
            <circle cx="12" cy="12" r="3"/>
        `;

        button.setAttribute("aria-label", "Sembunyikan kata sandi");
        button.title = "Sembunyikan kata sandi";

    } else {
        icon.innerHTML = `
            <path d="M3 3l18 18"/>
            <path d="M10.6 10.6a2 2 0 0 0 2.8 2.8"/>
            <path d="M9.9 5.2A10.8 10.8 0 0 1 12 5c5 0 8.3 4.5 9 7-.3 1.1-1 2.2-2 3.2"/>
            <path d="M6.6 6.6C4.5 7.8 3.3 10 3 12c.7 2.5 4 7 9 7 1.1 0 2.1-.2 3-.6"/>
        `;

        button.setAttribute("aria-label", "Tampilkan kata sandi");
        button.title = "Tampilkan kata sandi";
    }
};

$("logout-btn").onclick = logout;

$("menu-toggle").onclick = () => {
    $("sidebar").classList.add("open");
};

$("close-sidebar").onclick = () => {
    $("sidebar").classList.remove("open");
};

// Inisialisasi Aplikasi

setYear();
applyTheme();

if (configured()) {
    sb = createClient(
        window.SUPABASE_URL,
        window.SUPABASE_ANON_KEY
    );

    sb.auth.getSession().then(async ({ data }) => {
        if (data.session) {
            try {
                currentUser = data.session.user;
                profile = await getProfile(currentUser);

                enterApp();

            } catch {
                await sb.auth.signOut();
                showLogin();
            }
        }
    });
}

// Service Worker

if ("serviceWorker" in navigator) {
    window.addEventListener("load", () => {
        navigator.serviceWorker
            .register("service-worker.js")
            .catch(() => {});
    });
}
