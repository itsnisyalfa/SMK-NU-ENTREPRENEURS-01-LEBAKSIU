/* Laporan absensi: rentang tanggal, rekap per siswa, isi manual, pop-up unduhan. */
(function () {
    const SHOLAT = ["Subuh", "Dzuhur", "Ashar", "Maghrib", "Isya"];
    const STATUS = ["Hadir", "Izin", "Sakit", "Alpha"];
    const opsi = list => list.map(x => `<option>${x}</option>`).join("");
    const awalBulan = () => today().slice(0, 8) + "01";

    const namaKelas = r => r.profiles?.classes?.name || "Tanpa kelas";
    const perKelas = rows => [...new Set(rows.map(namaKelas))]
        .sort((a, b) => a.localeCompare(b, "id", { numeric: true }))
        .map(k => [k, rows.filter(r => namaKelas(r) === k)]);

    async function semuaSiswa() {
        const siswa = [];
        for (;;) {
            const { data, error } = await sb.from("profiles")
                .select("id,full_name,nis,classes(name)").eq("role", "siswa").order("full_name").order("id")
                .range(siswa.length, siswa.length + 499);
            if (error) { toast(error.message, "error"); return null; }
            if (!data.length) return siswa;
            siswa.push(...data);
        }
    }

    // Siswa tanpa catatan pada waktu sholat yang ada absensinya dianggap Alpha.
    async function lengkapiAlpha(rows, dari, sampai) {
        const siswa = await semuaSiswa();
        if (!siswa) return null;
        const kunci = (tanggal, sholat) => `${tanggal}|${sholat}`;
        const waktu = new Set(rows.map(r => kunci(r.attendance_date, r.prayer_name)));
        const sholat = $("rep-prayer").value;
        if (dari && dari === sampai && sholat) waktu.add(kunci(dari, sholat));
        const ada = new Set(rows.map(r => `${r.student_id}|${kunci(r.attendance_date, r.prayer_name)}`));
        const hasil = [...rows];
        siswa.forEach(s => {
            const dasar = { id: null, student_id: s.id, profiles: s };
            if (!waktu.size) hasil.push({ ...dasar, attendance_date: "-", prayer_name: "-", status: "-" });
            waktu.forEach(w => {
                if (ada.has(`${s.id}|${w}`)) return;
                const [attendance_date, prayer_name] = w.split("|");
                hasil.push({ ...dasar, attendance_date, prayer_name, status: "Alpha" });
            });
        });
        const nama = r => r.profiles?.full_name || "Nama belum diatur";
        return hasil.sort((a, b) => nama(a).localeCompare(nama(b), "id")
            || String(a.student_id).localeCompare(String(b.student_id))
            || a.attendance_date.localeCompare(b.attendance_date)
            || SHOLAT.indexOf(a.prayer_name) - SHOLAT.indexOf(b.prayer_name));
    }

    async function ambil() {
        const dari = $("rep-from").value, sampai = $("rep-to").value;
        if (dari && sampai && dari > sampai) { toast("Tanggal awal melebihi tanggal akhir.", "error"); return null; }
        const semua = [];
        for (;;) {
            let q = sb.from("attendance")
                .select("id,student_id,created_at,attendance_date,prayer_name,status,profiles(full_name,nis,classes(name))");
            if (dari) q = q.gte("attendance_date", dari);
            if (sampai) q = q.lte("attendance_date", sampai);
            if ($("rep-prayer").value) q = q.eq("prayer_name", $("rep-prayer").value);
            const { data, error } = await q.order("attendance_date").order("prayer_name").order("id")
                .range(semua.length, semua.length + 499);
            if (error) { toast(error.message, "error"); return null; }
            if (!data.length) {
                const lengkap = await lengkapiAlpha(semua, dari, sampai);
                if (!lengkap) return null;
                const kelas = $("rep-kelas").value;
                return kelas ? lengkap.filter(r => namaKelas(r) === kelas) : lengkap;
            }
            semua.push(...data);
        }
    }

    const identitas = r => [r.profiles?.full_name || "Nama belum diatur", String(r.profiles?.nis || ""), r.profiles?.classes?.name || ""];

    function susun(rows, jenis) {
        if (jenis === "rincian") return [
            ["No", "Tanggal", "Nama", "NIS", "Kelas", "Sholat", "Status"],
            ...rows.map((r, i) => [i + 1, r.attendance_date, ...identitas(r), r.prayer_name, r.status])
        ];
        const siswa = new Map();
        rows.forEach(r => {
            if (!siswa.has(r.student_id)) siswa.set(r.student_id, [...identitas(r), 0, 0, 0, 0]);
            const i = STATUS.indexOf(r.status);
            if (i >= 0) siswa.get(r.student_id)[3 + i]++;
        });
        return [["No", "Nama", "NIS", "Kelas", ...STATUS],
            ...[...siswa.values()].sort((a, b) => a[0].localeCompare(b[0])).map((s, i) => [i + 1, ...s])];
    }

    const periode = () => `${$("rep-from").value || "awal"} s.d. ${$("rep-to").value || "sekarang"}`;

    async function unduh(format) {
        if (format === "xlsx" ? !window.XLSX : !window.jspdf) return toast("Pustaka unduhan belum termuat. Muat ulang halaman.", "error");
        const rows = await ambil();
        if (!rows) return;
        if (!rows.length) return toast("Tidak ada data pada rentang ini.", "error");
        const jenis = $("dl-jenis").value;
        const nama = `${jenis}-absensi-${$("rep-kelas").value || "semua-kelas"}-${periode()}`.replaceAll(" ", "-");
        if (format === "xlsx") {
            const book = XLSX.utils.book_new();
            perKelas(rows).forEach(([kelas, isi]) => {
                const tabel = susun(isi, jenis);
                const sheet = XLSX.utils.aoa_to_sheet(tabel);
                sheet["!cols"] = tabel[0].map(h => ({ wch: h === "Nama" ? 32 : h === "No" ? 5 : 13 }));
                XLSX.utils.book_append_sheet(book, sheet, kelas.replace(/[\\/?*:\[\]]/g, "-").slice(0, 31));
            });
            XLSX.writeFile(book, `${nama}.xlsx`);
        } else {
            const doc = new jspdf.jsPDF();
            perKelas(rows).forEach(([kelas, isi], i) => {
                if (i) doc.addPage();
                const tabel = susun(isi, jenis);
                doc.setFontSize(13);
                doc.text("Absensi Sholat - SMK NU Entrepreneur 01 Lebaksiu", 14, 15);
                doc.setFontSize(10);
                doc.text(`Kelas: ${kelas}   Periode: ${periode()}   Sholat: ${$("rep-prayer").value || "Semua"}`, 14, 22);
                doc.autoTable({ head: [tabel[0]], body: tabel.slice(1), startY: 27, theme: "grid", styles: { fontSize: 8 }, headStyles: { fillColor: [13, 106, 73] } });
            });
            doc.save(`${nama}.pdf`);
        }
        $("dl-dialog").close();
    }

    async function tampilkan() {
        const rows = await ambil();
        if (!rows) return;
        const hasil = $("report-results");
        if (!rows.length) { hasil.innerHTML = empty("Tidak ada data absensi pada rentang ini."); return; }
        const tabel = (data, bukti, daftar) => `<div class="table-wrap"><table>
            <thead><tr>${data[0].map(h => `<th>${h}</th>`).join("")}${bukti ? "<th>Bukti</th>" : ""}</tr></thead>
            <tbody>${data.slice(1).map((b, i) => `<tr>${b.map(x => `<td>${safe(String(x))}</td>`).join("")}${bukti
                ? `<td>${daftar[i].id ? `<button class="btn btn-outline btn-sm" data-evidence="${daftar[i].id}">Lihat bukti</button>` : "-"}</td>` : ""}</tr>`).join("")}</tbody>
        </table></div>`;
        hasil.innerHTML =
            `<div class="rekap-total">${STATUS.map(s => `<div><strong>${rows.filter(r => r.status === s).length}</strong>${s}</div>`).join("")}</div>
             ${perKelas(rows).map(([kelas, isi]) => `<details class="kelas-blok" open>
                <summary>Kelas ${safe(kelas)}</summary>
                <h3>Rekap per siswa</h3>${tabel(susun(isi, "rekap"))}
                <h3>Rincian absensi</h3>${tabel(susun(isi, "rincian"), true, isi)}
             </details>`).join("")}`;
        hasil.querySelectorAll("[data-evidence]").forEach(b => {
            b.onclick = () => showEvidenceDetail(b.dataset.evidence, rows.find(r => r.id === b.dataset.evidence));
        });
    }

    loadReports = async function () {
        if (profile.role !== "admin") return;
        $("view-reports").innerHTML =
            heading("Laporan Absensi", "Rekap kehadiran sholat siswa sesuai rentang tanggal.") +
            `<section class="panel">
                <div class="toolbar rekap-filter">
                    <label>Dari <input class="field-control" type="date" id="rep-from" value="${awalBulan()}"></label>
                    <label>Sampai <input class="field-control" type="date" id="rep-to" value="${today()}"></label>
                    <label>Kelas <select class="field-control" id="rep-kelas"><option value="">Semua kelas</option></select></label>
                    <label>Sholat <select class="field-control" id="rep-prayer"><option value="">Semua sholat</option>${opsi(SHOLAT)}</select></label>
                </div>
                <div class="toolbar rekap-filter">
                    <button class="btn btn-outline btn-sm" data-rentang="hari">Hari ini</button>
                    <button class="btn btn-outline btn-sm" data-rentang="bulan">Bulan ini</button>
                    <button class="btn btn-outline btn-sm" data-rentang="semua">Semua</button>
                    <button class="btn btn-primary btn-sm" id="rep-filter">Tampilkan</button>
                    <button class="btn btn-primary btn-sm" id="rep-download">Unduh laporan</button>
                    <button class="btn btn-outline btn-sm" id="rep-manual">Isi manual</button>
                </div>
                <div class="toolbar rekap-filter hidden" id="manual-form">
                    <select class="field-control" id="man-siswa" aria-label="Siswa"></select>
                    <input class="field-control" type="date" id="man-date" aria-label="Tanggal" value="${today()}">
                    <select class="field-control" id="man-prayer" aria-label="Sholat">${opsi(SHOLAT)}</select>
                    <select class="field-control" id="man-status" aria-label="Status">${opsi(STATUS)}</select>
                    <button class="btn btn-primary btn-sm" id="man-save">Simpan absensi</button>
                </div>
                <div id="report-results"></div>
                <dialog id="dl-dialog" class="dl-dialog" aria-label="Unduh laporan">
                    <h3>Unduh laporan</h3>
                    <p id="dl-info"></p>
                    <select class="field-control" id="dl-jenis" aria-label="Isi laporan">
                        <option value="rekap">Rekap per siswa</option>
                        <option value="rincian">Rincian per absensi</option>
                    </select>
                    <button class="btn btn-primary" id="dl-xlsx">Unduh Excel</button>
                    <button class="btn btn-primary" id="dl-pdf">Unduh PDF</button>
                    <button class="btn btn-outline" id="dl-close">Batal</button>
                </dialog>
            </section>`;
        $("view-reports").querySelectorAll("[data-rentang]").forEach(b => {
            b.onclick = () => {
                const r = b.dataset.rentang;
                $("rep-from").value = r === "semua" ? "" : r === "hari" ? today() : awalBulan();
                $("rep-to").value = r === "semua" ? "" : today();
                tampilkan();
            };
        });
        $("rep-filter").onclick = tampilkan;
        $("rep-download").onclick = () => {
            $("dl-info").textContent = `${$("rep-kelas").value || "Semua kelas"}, periode ${periode()}, ${$("rep-prayer").value || "semua sholat"}.`;
            $("dl-dialog").showModal();
        };
        $("dl-close").onclick = () => $("dl-dialog").close();
        $("dl-xlsx").onclick = () => unduh("xlsx");
        $("dl-pdf").onclick = () => unduh("pdf");
        $("rep-manual").onclick = async () => {
            $("manual-form").classList.toggle("hidden");
            const pilih = $("man-siswa");
            if (pilih.options.length) return;
            const { data, error } = await sb.from("profiles")
                .select("id,full_name,nis,classes(name)").eq("role", "siswa").order("full_name");
            if (error) return toast(error.message, "error");
            pilih.innerHTML = '<option value="">Pilih siswa</option>' + data.map(s =>
                `<option value="${safe(s.id)}">${safe(s.full_name)} - ${safe(s.classes?.name || s.nis)}</option>`).join("");
        };
        $("man-save").onclick = async () => {
            if (!$("man-siswa").value || !$("man-date").value) return toast("Pilih siswa dan tanggal dulu.", "error");
            $("man-save").disabled = true;
            const { error } = await sb.rpc("input_absensi_manual", {
                p_student: $("man-siswa").value, p_date: $("man-date").value,
                p_prayer: $("man-prayer").value, p_status: $("man-status").value
            });
            $("man-save").disabled = false;
            if (error) return toast(error.message, "error");
            toast("Absensi tersimpan.");
            tampilkan();
        };
        $("rep-kelas").onchange = tampilkan;
        sb.from("classes").select("name").order("name").then(({ data, error }) => {
            if (error) return toast(error.message, "error");
            $("rep-kelas").insertAdjacentHTML("beforeend",
                data.map(k => `<option>${safe(k.name)}</option>`).join(""));
        });
        tampilkan();
    };
})();
