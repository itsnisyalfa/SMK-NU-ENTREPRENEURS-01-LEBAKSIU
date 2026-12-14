/* Penyempurnaan antarmuka: laci navigasi responsif & label tabel untuk layar kecil.
   Tidak mengubah logika data aplikasi (js/app.js). */
(function () {
    const sidebar = document.getElementById("sidebar");
    const backdrop = document.getElementById("sidebar-backdrop");

    const closeSidebar = () => sidebar && sidebar.classList.remove("open");

    if (backdrop) backdrop.addEventListener("click", closeSidebar);

    document.addEventListener("keydown", e => {
        if (e.key === "Escape") closeSidebar();
    });

    // Tutup laci bila layar melebar kembali ke tampilan desktop.
    window.matchMedia("(min-width: 1025px)").addEventListener("change", e => {
        if (e.matches) closeSidebar();
    });

    // Beri atribut data-label pada sel tabel agar tabel dapat tampil sebagai kartu di ponsel.
    function labelTables(root) {
        root.querySelectorAll("table").forEach(table => {
            const heads = Array.from(table.querySelectorAll("thead th")).map(th => th.textContent.trim());
            if (!heads.length) return;
            table.querySelectorAll("tbody tr").forEach(tr => {
                Array.from(tr.children).forEach((td, i) => {
                    if (td.tagName === "TD" && td.colSpan === 1 && heads[i] && !td.hasAttribute("data-label")) {
                        td.setAttribute("data-label", heads[i]);
                    }
                });
            });
        });
    }

    const content = document.querySelector(".page-content");
    if (content) {
        let queued = false;
        new MutationObserver(() => {
            if (queued) return;
            queued = true;
            requestAnimationFrame(() => {
                queued = false;
                labelTables(content);
            });
        }).observe(content, { childList: true, subtree: true });
        labelTables(content);
    }
})();

/* Beranda interaktif: menu cepat melayang dan kartu yang bisa diklik. */
(function () {
    const view = document.getElementById("view-dashboard");
    if (!view) return;

    function makeLink(el, target) {
        if (el.classList.contains("is-link")) return;
        el.classList.add("is-link");
        el.tabIndex = 0;
        el.setAttribute("role", "button");
        el.addEventListener("click", e => {
            if (!e.target.closest("button, a")) navigate(target);
        });
        el.addEventListener("keydown", e => {
            if (e.target === el && (e.key === "Enter" || e.key === " ")) {
                e.preventDefault();
                navigate(target);
            }
        });
    }

    function enhance() {
        const banner = view.querySelector(".welcome-banner");
        if (!banner) return;
        const items = navItems();
        const admin = items.some(item => item[0] === "students");

        if (!view.querySelector(".quick-menu")) {
            const menu = document.createElement("div");
            menu.className = "quick-menu";
            items.filter(item => item[0] !== "dashboard").forEach(([id, icon, label]) => {
                const button = document.createElement("button");
                button.type = "button";
                button.className = "quick-item";
                button.innerHTML = `<span>${navIcon(icon)}</span>${label}`;
                button.onclick = () => navigate(id);
                menu.appendChild(button);
            });
            banner.after(menu);
        }

        const avatar = banner.querySelector(".welcome-avatar");
        if (avatar) makeLink(avatar, "profile");

        view.querySelectorAll(".stat-card").forEach(card => {
            const label = card.querySelector("small")?.textContent || "";
            makeLink(card, !admin ? "history"
                : /total/i.test(label) ? "students"
                : /qr|sesi/i.test(label) ? "qr"
                : "reports");
        });
        view.querySelectorAll(".prayer-card").forEach(card =>
            makeLink(card, admin ? "schedules" : card.classList.contains("is-done") ? "history" : "scan"));
        view.querySelectorAll(".next-prayer-card").forEach(card =>
            makeLink(card, admin ? "schedules" : "scan"));
    }

    new MutationObserver(enhance).observe(view, { childList: true, subtree: true });
    enhance();
})();

/* Foto profil bisa diperbesar: ketuk/klik foto di halaman Profil. */
(function () {
    function close(box) {
        box.remove();
        document.removeEventListener("keydown", onKey);
    }
    function onKey(e) {
        if (e.key === "Escape") {
            const box = document.querySelector(".photo-lightbox");
            if (box) close(box);
        }
    }
    document.addEventListener("click", e => {
        const img = e.target.closest("img.profile-avatar");
        if (!img) return;

        const box = document.createElement("div");
        box.className = "photo-lightbox";
        box.setAttribute("role", "dialog");
        box.setAttribute("aria-label", "Foto profil diperbesar");
        box.innerHTML = '<img alt="Foto profil diperbesar"><button type="button" aria-label="Tutup">&times;</button>';
        box.querySelector("img").src = img.src;
        box.addEventListener("click", ev => {
            if (ev.target === box || ev.target.closest("button")) close(box);
        });
        document.body.appendChild(box);
        document.addEventListener("keydown", onKey);
    });
})();

/* Dropdown tema bergaya gelembung: menggantikan <select id="theme-mode"> secara visual.
   <select> asli tetap ada (tersembunyi) sehingga logika tema di app.js tidak berubah. */
(function () {
    const ICONS = {
        system: '<svg viewBox="0 0 24 24"><rect x="3" y="4" width="18" height="12" rx="2"/><path d="M8 20h8M12 16v4"/></svg>',
        light: '<svg viewBox="0 0 24 24"><circle cx="12" cy="12" r="4"/><path d="M12 2v2M12 20v2M4.9 4.9l1.4 1.4M17.7 17.7l1.4 1.4M2 12h2M20 12h2M4.9 19.1l1.4-1.4M17.7 6.3l1.4-1.4"/></svg>',
        dark: '<svg viewBox="0 0 24 24"><path d="M21 12.8A9 9 0 1 1 11.2 3 7 7 0 0 0 21 12.8Z"/></svg>'
    };
    const CHEVRON = '<svg viewBox="0 0 24 24"><path d="m6 9 6 6 6-6"/></svg>';

    function spawn(host, count, mode) {
        for (let i = 0; i < count; i++) {
            const b = document.createElement("i");
            b.className = "bub " + mode;
            const size = 9 + Math.random() * (mode === "burst" ? 12 : 16);
            b.style.setProperty("--s", size + "px");
            b.style.setProperty("--tone", String(i % 4));
            if (mode === "rise") {
                b.style.left = 6 + Math.random() * 88 + "%";
                b.style.setProperty("--sx", (Math.random() * 26 - 13) + "px");
                b.style.animationDelay = Math.random() * 0.7 + "s";
                b.style.animationDuration = 1.6 + Math.random() * 1.4 + "s";
            } else {
                const angle = Math.random() * Math.PI * 2;
                const dist = 26 + Math.random() * 44;
                b.style.left = "50%";
                b.style.top = "50%";
                b.style.setProperty("--dx", Math.cos(angle) * dist + "px");
                b.style.setProperty("--dy", Math.sin(angle) * dist + "px");
                b.style.animationDelay = Math.random() * 0.08 + "s";
            }
            b.addEventListener("animationend", () => b.remove());
            host.appendChild(b);
        }
    }

    function enhance(select) {
        if (select.dataset.bubble) return;
        select.dataset.bubble = "1";

        const wrap = document.createElement("div");
        wrap.className = "bubble-select";
        select.parentNode.insertBefore(wrap, select);
        wrap.appendChild(select);
        select.classList.add("bubble-native");
        select.tabIndex = -1;
        select.setAttribute("aria-hidden", "true");

        const trigger = document.createElement("button");
        trigger.type = "button";
        trigger.className = "bubble-trigger";
        trigger.setAttribute("aria-haspopup", "listbox");
        trigger.setAttribute("aria-expanded", "false");

        const menu = document.createElement("ul");
        menu.className = "bubble-menu";
        menu.setAttribute("role", "listbox");
        menu.hidden = true;

        const items = Array.from(select.options).map((opt, i) => {
            const li = document.createElement("li");
            li.className = "bubble-option";
            li.setAttribute("role", "option");
            li.tabIndex = -1;
            li.dataset.value = opt.value;
            li.style.setProperty("--i", i);
            li.innerHTML = `<span class="bubble-ico">${ICONS[opt.value] || ""}</span><span class="bubble-txt">${opt.text}</span><span class="bubble-check">&#10003;</span>`;
            menu.appendChild(li);
            return li;
        });

        wrap.append(trigger, menu);

        function sync() {
            const opt = select.options[select.selectedIndex] || select.options[0];
            if (trigger.dataset.value !== opt.value) {
                trigger.dataset.value = opt.value;
                trigger.innerHTML = `<span class="bubble-ico">${ICONS[opt.value] || ""}</span><span class="bubble-txt">${opt.text}</span><span class="bubble-chev">${CHEVRON}</span>`;
            }
            items.forEach(li => {
                const on = li.dataset.value === opt.value;
                li.classList.toggle("selected", on);
                li.setAttribute("aria-selected", on ? "true" : "false");
            });
        }

        function isOpen() { return wrap.classList.contains("open"); }

        function open() {
            sync();
            menu.hidden = false;
            wrap.classList.remove("up");
            wrap.classList.add("open");
            trigger.setAttribute("aria-expanded", "true");
            const r = menu.getBoundingClientRect();
            if (r.bottom > window.innerHeight - 8 && trigger.getBoundingClientRect().top > r.height + 16) {
                wrap.classList.add("up");
            }
            menu.querySelectorAll(".bub").forEach(b => b.remove());
            spawn(menu, 9, "rise");
            const cur = items.find(li => li.classList.contains("selected")) || items[0];
            cur.focus({ preventScroll: true });
        }

        function close(refocus) {
            if (!isOpen()) return;
            wrap.classList.remove("open");
            trigger.setAttribute("aria-expanded", "false");
            menu.hidden = true;
            menu.querySelectorAll(".bub").forEach(b => b.remove());
            if (refocus) trigger.focus({ preventScroll: true });
        }

        function choose(li) {
            const changed = select.value !== li.dataset.value;
            select.value = li.dataset.value;
            if (changed) select.dispatchEvent(new Event("change", { bubbles: true }));
            sync();
            spawn(trigger, 12, "burst");
            close(true);
        }

        trigger.addEventListener("click", () => (isOpen() ? close(false) : open()));
        trigger.addEventListener("keydown", e => {
            if (e.key === "ArrowDown" || e.key === "ArrowUp") {
                e.preventDefault();
                if (!isOpen()) open();
            }
        });

        menu.addEventListener("click", e => {
            const li = e.target.closest(".bubble-option");
            if (li) choose(li);
        });
        menu.addEventListener("keydown", e => {
            const idx = items.indexOf(document.activeElement);
            if (e.key === "ArrowDown") { e.preventDefault(); items[(idx + 1) % items.length].focus(); }
            else if (e.key === "ArrowUp") { e.preventDefault(); items[(idx - 1 + items.length) % items.length].focus(); }
            else if (e.key === "Home") { e.preventDefault(); items[0].focus(); }
            else if (e.key === "End") { e.preventDefault(); items[items.length - 1].focus(); }
            else if (e.key === "Enter" || e.key === " ") { e.preventDefault(); if (idx > -1) choose(items[idx]); }
            else if (e.key === "Escape") { e.preventDefault(); close(true); }
            else if (e.key === "Tab") close(false);
        });

        document.addEventListener("click", e => { if (!e.composedPath().includes(wrap)) close(false); });

        sync();
        // app.js mengisi nilai <select> setelah markup dibuat; sinkronkan ulang sesudahnya.
        requestAnimationFrame(sync);
        setTimeout(sync, 150);
    }

    function scan() {
        document.querySelectorAll("select#theme-mode:not([data-bubble])").forEach(enhance);
    }

    new MutationObserver(scan).observe(document.body, { childList: true, subtree: true });
    scan();
})();
