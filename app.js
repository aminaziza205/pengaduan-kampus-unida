/**
 * Portal Pengaduan Gangguan Listrik dan Fasilitas Kampus - UNIDA Gontor
 * Frontend SPA statis: autentikasi, upload bukti, dan CRUD langsung ke Supabase.
 *
 * Susunan bagian:
 *   1. Konfigurasi, konstanta, dan referensi elemen
 *   2. Utilitas umum dan pesan kesalahan
 *   3. Autentikasi dan sesi
 *   4. Navigasi halaman
 *   5. Ringkasan laporan (RPC)
 *   6. Formulir pengaduan dan upload foto
 *   7. Riwayat dan pelacakan (Mahasiswa/Dosen)
 *   8. Kelola laporan (Petugas/Admin)
 *   9. Kelola pengguna (Admin)
 *  10. Dialog detail laporan
 *  11. Halaman & dialog Tentang
 *  12. Event binding dan inisialisasi
 */
(function () {
    "use strict";

    // =====================================================================
    // 1. KONFIGURASI, KONSTANTA, DAN REFERENSI ELEMEN
    // =====================================================================
    const CONFIG = window.APP_CONFIG || {};
    const SUPABASE_URL = CONFIG.SUPABASE_URL || "";
    const SUPABASE_KEY = CONFIG.SUPABASE_PUBLISHABLE_KEY || "";
    const STORAGE_BUCKET = CONFIG.STORAGE_BUCKET || "bukti-pengaduan";
    const MAX_PHOTO_SIZE = Number(CONFIG.MAX_PHOTO_SIZE) || 2 * 1024 * 1024;
    const ALLOWED_PHOTO_TYPES = Array.isArray(CONFIG.ALLOWED_PHOTO_TYPES)
        ? CONFIG.ALLOWED_PHOTO_TYPES
        : ["image/jpeg", "image/png", "image/webp"];

    const CATEGORIES = [
        "Lampu ruang kelas mati",
        "Kipas angin tidak berfungsi",
        "Stop kontak rusak",
        "AC tidak menyala",
        "Listrik padam pada gedung tertentu",
        "Saklar lampu rusak",
        "MCB turun/sering trip"
    ];
    const FLOORS = ["1", "2", "3", "4"];
    const ROOMS_PER_FLOOR = 35;
    const BUILDING = "Gedung Utama";
    const STATUSES = ["Menunggu", "Diproses", "Selesai"];
    const ROLE_LABELS = {
        mahasiswa: "Mahasiswa",
        dosen: "Dosen",
        admin: "Admin & Petugas"
    };
    const PAGE_ACCESS = {
        beranda: ["mahasiswa", "dosen"],
        ajukan: ["mahasiswa", "dosen"],
        riwayat: ["mahasiswa", "dosen"],
        tentang: ["mahasiswa", "dosen", "admin"],
        kelola: ["admin"],
        pengguna: ["admin"]
    };
    const PAGE_TITLES = {
        beranda: "Beranda",
        ajukan: "Ajukan Laporan",
        riwayat: "Riwayat & Status",
        tentang: "Tentang",
        kelola: "Kelola Laporan",
        pengguna: "Kelola Pengguna"
    };
    const REPORT_COLUMNS = "id, user_id, kategori, gedung, lantai, ruangan, keterangan, foto, status, created_at, updated_at";
    const UUID_PATTERN = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
    const EMAIL_PATTERN = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;
    const AUTH_COPY = {
        login: {
            title: "Masuk ke portal",
            description: "Gunakan akun kampus Anda untuk melapor atau menangani pengaduan."
        },
        register: {
            title: "Buat akun mahasiswa/dosen",
            description: "Daftar mandiri dengan email Gmail. Akun Admin & Petugas diberikan oleh pengelola kampus."
        },
        forgot: {
            title: "Reset kata sandi",
            description: "Masukkan email terdaftar Anda untuk menerima tautan pengaturan ulang kata sandi."
        },
        reset: {
            title: "Buat kata sandi baru",
            description: "Masukkan kata sandi baru untuk mengamankan kembali akun Anda."
        }
    };

    const $ = (id) => document.getElementById(id);

    // Layar autentikasi
    const authPanel = $("authPanel");
    const authTabs = $("authTabs");
    const authTitle = $("authTitle");
    const authDescription = $("authDescription");
    const authMessage = $("authMessage");
    const loginForm = $("loginForm");
    const registerForm = $("registerForm");
    const forgotForm = $("forgotForm");
    const resetPasswordForm = $("resetPasswordForm");
    const loginTab = $("loginTab");
    const registerTab = $("registerTab");
    const loginEmail = $("loginEmail");
    const loginPassword = $("loginPassword");
    const registerName = $("registerName");
    const registerEmail = $("registerEmail");
    const registerRole = $("registerRole");
    const registerPassword = $("registerPassword");
    const forgotEmail = $("forgotEmail");
    const resetNewPassword = $("resetNewPassword");
    const resetConfirmPassword = $("resetConfirmPassword");
    const cancelResetButton = $("cancelResetButton");
    const openAboutButton = $("openAboutButton");
    let isPasswordRecovery = false;

    // Kerangka aplikasi
    const appShell = $("appShell");
    const logoutButton = $("logoutButton");
    const accountAvatar = $("accountAvatar");
    const accountName = $("accountName");
    const accountRole = $("accountRole");
    const homeGreeting = $("homeGreeting");
    const homeSummaryMessage = $("homeSummaryMessage");
    const staffSummaryMessage = $("staffSummaryMessage");

    // Formulir pengaduan
    const reportForm = $("reportForm");
    const reportSubmitButton = $("reportSubmitButton");
    const kategoriSelect = $("kategori");
    const gedungInput = $("gedung");
    const lantaiSelect = $("lantai");
    const ruanganSelect = $("ruangan");
    const keteranganInput = $("keterangan");
    const formMessage = $("formMessage");
    const fotoInput = $("fotoInput");
    const uploadZone = $("uploadZone");
    const uploadPreview = $("uploadPreview");
    const previewImage = $("previewImage");
    const previewName = $("previewName");
    const previewSize = $("previewSize");
    const changePhotoButton = $("changePhotoButton");
    const removePhotoButton = $("removePhotoButton");
    const trackingReceipt = $("trackingReceipt");
    const receiptCode = $("receiptCode");
    const copyReceiptCode = $("copyReceiptCode");
    const viewReceiptDetail = $("viewReceiptDetail");

    // Riwayat & pelacakan
    const trackingForm = $("trackingForm");
    const trackingCodeInput = $("trackingCode");
    const trackingMessage = $("trackingMessage");
    const trackingResult = $("trackingResult");
    const historyFilter = $("historyFilter");
    const historyCount = $("historyCount");
    const historyMessage = $("historyMessage");
    const historyList = $("historyList");
    const refreshHistoryButton = $("refreshHistoryButton");

    // Kelola laporan
    const staffSearch = $("staffSearch");
    const staffStatusFilter = $("staffStatusFilter");
    const staffCategoryFilter = $("staffCategoryFilter");
    const managementMessage = $("managementMessage");
    const reportsTableBody = $("reportsTableBody");
    const refreshReportsButton = $("refreshReportsButton");
    const clearDoneReportsButton = $("clearDoneReportsButton");

    // Kelola pengguna
    const usersMessage = $("usersMessage");
    const userSearch = $("userSearch");
    const usersTableBody = $("usersTableBody");
    const refreshUsersButton = $("refreshUsersButton");

    // Dialog konfirmasi aksi
    const confirmDialog = $("confirmDialog");
    const confirmEyebrow = $("confirmEyebrow");
    const confirmTitle = $("confirmTitle");
    const confirmMessage = $("confirmMessage");
    const confirmClose = $("confirmClose");
    const confirmCancelButton = $("confirmCancelButton");
    const confirmOkButton = $("confirmOkButton");
    let pendingConfirmAction = null;

    // Dialog detail laporan
    const detailDialog = $("detailDialog");
    const detailTitle = $("detailTitle");
    const detailBody = $("detailBody");
    const detailClose = $("detailClose");

    // Tentang
    const aboutDialog = $("aboutDialog");
    const aboutClose = $("aboutClose");
    const aboutDialogBody = $("aboutDialogBody");
    const aboutPageContent = $("aboutPageContent");
    const aboutTemplate = $("aboutTemplate");

    // PWA & Notifikasi Real-time
    const installAppButton = $("installAppButton");
    const notifWrap = $("notifWrap");
    const notifBellButton = $("notifBellButton");
    const notifBadge = $("notifBadge");
    const notifDropdown = $("notifDropdown");
    const markAllReadButton = $("markAllReadButton");
    const enableBrowserNotifButton = $("enableBrowserNotifButton");
    const notifList = $("notifList");
    const toastContainer = $("toastContainer");

    // State aplikasi
    let db = null;
    let currentUser = null;
    let currentProfile = null;
    let currentPage = "";
    let pendingPhoto = null; // { file, url }
    let lastSubmittedReport = null;
    let studentReports = [];
    let staffReports = [];
    let staffProfiles = new Map();
    let usersList = [];
    let sessionSequence = 0;
    let manualSignOut = false;
    let deferredInstallPrompt = null;
    let realtimeChannel = null;
    let notifications = [];

    // =====================================================================
    // 2. UTILITAS UMUM DAN PESAN KESALAHAN
    // =====================================================================
    function el(tag, className, text) {
        const node = document.createElement(tag);
        if (className) {
            node.className = className;
        }
        if (text !== undefined && text !== null) {
            node.textContent = text;
        }
        return node;
    }

    function showMessage(element, message, type) {
        if (!element) {
            return;
        }
        element.textContent = message;
        element.dataset.type = type || "info";
        element.hidden = false;
    }

    function clearMessage(element) {
        if (!element) {
            return;
        }
        element.textContent = "";
        element.hidden = true;
        delete element.dataset.type;
    }

    function setBusy(button, busy, busyText) {
        if (!button) {
            return;
        }
        if (busy) {
            if (!button.dataset.originalHtml) {
                button.dataset.originalHtml = button.innerHTML;
            }
            button.textContent = busyText || "Memproses...";
            button.disabled = true;
            return;
        }
        if (button.dataset.originalHtml) {
            button.innerHTML = button.dataset.originalHtml;
            delete button.dataset.originalHtml;
        }
        button.disabled = false;
    }

    function formatNumber(value) {
        const number = Number(value);
        return Number.isFinite(number) ? new Intl.NumberFormat("id-ID").format(number) : "0";
    }

    function formatDateTime(value) {
        if (!value) {
            return "-";
        }
        const date = new Date(value);
        if (Number.isNaN(date.getTime())) {
            return "-";
        }
        return new Intl.DateTimeFormat("id-ID", { dateStyle: "medium", timeStyle: "short" }).format(date);
    }

    function formatFileSize(bytes) {
        if (bytes >= 1024 * 1024) {
            return (bytes / (1024 * 1024)).toFixed(2).replace(".", ",") + " MB";
        }
        return Math.max(1, Math.round(bytes / 1024)) + " KB";
    }

    function truncate(text, maxLength) {
        const value = String(text || "");
        return value.length > maxLength ? value.slice(0, maxLength - 1).trimEnd() + "…" : value;
    }

    function isHttpUrl(value) {
        return typeof value === "string" && /^https?:\/\//i.test(value);
    }

    function getInitials(name) {
        const parts = String(name || "Pengguna").trim().split(/\s+/).filter(Boolean);
        if (parts.length === 0) {
            return "U";
        }
        const first = parts[0].charAt(0);
        const last = parts.length > 1 ? parts[parts.length - 1].charAt(0) : "";
        return (first + last).toUpperCase();
    }

    function randomId() {
        if (window.crypto && typeof window.crypto.randomUUID === "function") {
            return window.crypto.randomUUID();
        }
        return "xxxxxxxx-xxxx-4xxx-yxxx-xxxxxxxxxxxx".replace(/[xy]/g, (char) => {
            const random = (Math.random() * 16) | 0;
            const value = char === "x" ? random : (random & 0x3) | 0x8;
            return value.toString(16);
        });
    }

    function roomNumbersForFloor(floor) {
        const floorNumber = Number(floor);
        if (!Number.isInteger(floorNumber) || floorNumber < 1 || floorNumber > 4) {
            return [];
        }
        const rooms = [];
        for (let index = 1; index <= ROOMS_PER_FLOOR; index += 1) {
            rooms.push(String(floorNumber * 100 + index));
        }
        return rooms;
    }

    function locationText(report) {
        return [report.gedung || BUILDING, "Lantai " + report.lantai, "Ruang " + report.ruangan].join(" · ");
    }

    function statusBadge(status) {
        const normalized = STATUSES.includes(status) ? status : "Menunggu";
        return el("span", "status-badge status-" + normalized.toLowerCase(), normalized);
    }

    function makeThumb(report, altText) {
        if (!isHttpUrl(report.foto)) {
            return null;
        }
        const image = document.createElement("img");
        image.className = "thumb";
        image.src = report.foto;
        image.alt = altText || "Foto bukti kerusakan";
        image.loading = "lazy";
        image.referrerPolicy = "no-referrer";
        image.addEventListener("error", () => {
            image.replaceWith(el("span", "thumb-fallback", "Foto tidak tersedia"));
        });
        return image;
    }

    function errorText(error, fallback) {
        const defaultMessage = fallback || "Terjadi kesalahan. Silakan coba lagi.";
        if (!error) {
            return defaultMessage;
        }
        const raw = typeof error === "string" ? error : String(error.message || "");
        const code = typeof error === "object" ? String(error.code || error.error_code || error.name || "") : "";
        const combined = (code + " " + raw).toLowerCase();

        if (["failed to fetch", "networkerror", "load failed", "network request failed"].some((text) => combined.includes(text))) {
            return "Tidak dapat terhubung ke Supabase. Periksa koneksi internet dan konfigurasi di config.js.";
        }
        if (["pgrst202", "could not find the function", "schema cache"].some((text) => combined.includes(text))) {
            return "Fungsi database belum terpasang. Jalankan seluruh isi supabase.sql terbaru di Supabase SQL Editor.";
        }
        if (combined.includes("bucket not found")) {
            return "Bucket penyimpanan \"" + STORAGE_BUCKET + "\" belum tersedia. Jalankan seluruh isi supabase.sql terbaru di Supabase SQL Editor.";
        }
        if (["payload too large", "maximum allowed size", "exceeded the maximum allowed size", "file size"].some((text) => combined.includes(text))) {
            return "Ukuran foto melebihi batas 2 MB. Pilih foto yang lebih kecil lalu coba lagi.";
        }
        if (combined.includes("mime type") && combined.includes("not supported")) {
            return "Format foto tidak didukung. Gunakan JPG, PNG, atau WEBP.";
        }
        if (["row-level security", "permission denied", "42501"].some((text) => combined.includes(text))) {
            return "Izin akses database ditolak. Pastikan Anda login dengan peran yang benar dan supabase.sql terbaru sudah dijalankan.";
        }
        return raw || defaultMessage;
    }

    function authErrorText(error) {
        if (!error) {
            return "Proses autentikasi gagal. Silakan coba lagi.";
        }
        const raw = String(error.message || "");
        const code = String(error.code || error.error_code || "").toLowerCase();
        const message = raw.toLowerCase();

        if (
            ["otp_expired", "access_denied"].includes(code)
            || message.includes("invalid or has expired")
            || message.includes("link is invalid")
            || message.includes("has expired")
        ) {
            return "Tautan reset kata sandi tidak valid atau sudah kedaluwarsa. Silakan minta tautan baru melalui menu Lupa kata sandi.";
        }
        if (code === "invalid_credentials" || message.includes("invalid login credentials")) {
            return "Email atau kata sandi salah. Periksa kembali lalu coba lagi.";
        }
        if (message.includes("redirect") && (message.includes("not allowed") || message.includes("invalid"))) {
            return "Alamat tujuan reset kata sandi belum diizinkan. Tambahkan domain aplikasi ke Redirect URLs di Supabase Auth.";
        }
        if (code === "email_not_confirmed" || message.includes("email not confirmed")) {
            return "Email Anda belum dikonfirmasi. Buka tautan konfirmasi di inbox Gmail, lalu masuk kembali.";
        }
        if (["user_already_exists", "email_exists"].includes(code) || message.includes("already been registered") || message.includes("already registered")) {
            return "Email ini sudah terdaftar. Silakan masuk melalui tab Masuk.";
        }
        if (code === "email_address_invalid" || (message.includes("email address") && message.includes("invalid"))) {
            return "Alamat Gmail ditolak validasi Supabase Auth. Bagian sebelum @gmail.com harus minimal 6 karakter; contoh: nama.anda@gmail.com.";
        }
        if (code === "over_email_send_rate_limit" || message.includes("email rate limit") || message.includes("rate limit")) {
            return "Batas pengiriman email Supabase sedang tercapai. Tunggu sekitar 1 jam, atau masuk menggunakan akun resmi kampus.";
        }
        if (code === "weak_password" || message.includes("password should be") || message.includes("weak password")) {
            return "Kata sandi terlalu lemah. Gunakan minimal 8 karakter yang sulit ditebak.";
        }
        if (code === "signup_disabled" || message.includes("signups not allowed")) {
            return "Pendaftaran mandiri sedang dinonaktifkan di pengaturan Supabase Auth.";
        }
        if (code === "email_provider_disabled" || message.includes("email logins are disabled")) {
            return "Login dengan email sedang dinonaktifkan di pengaturan Supabase Auth.";
        }
        if (code === "validation_failed" || message.includes("unable to validate email")) {
            return "Format email tidak valid. Periksa kembali alamat email Anda.";
        }
        return errorText(error, "Proses autentikasi gagal. Silakan coba lagi.");
    }

    // Membaca error yang dikembalikan Supabase pada URL redirect (hash/query),
    // misalnya tautan reset password yang sudah kedaluwarsa.
    function authRedirectError() {
        const sources = [
            window.location.search.replace(/^\?/, ""),
            window.location.hash.replace(/^#/, "")
        ];
        for (const source of sources) {
            if (!source) {
                continue;
            }
            const params = new URLSearchParams(source);
            const code = params.get("error_code") || params.get("error") || "";
            const description = params.get("error_description") || "";
            if (code || description) {
                return { code, message: description };
            }
        }
        return null;
    }

    // =====================================================================
    // 3. AUTENTIKASI DAN SESI
    // =====================================================================
    function resetPasswordVisibility() {
        document.querySelectorAll("[data-password-toggle]").forEach((toggle) => {
            const target = $(toggle.dataset.passwordToggle);
            if (target) {
                target.type = "password";
            }
            toggle.setAttribute("aria-pressed", "false");
            toggle.setAttribute("aria-label", "Tampilkan kata sandi");
            toggle.setAttribute("title", "Tampilkan kata sandi");
        });
    }

    function togglePasswordVisibility(toggle) {
        const target = $(toggle.dataset.passwordToggle);
        if (!target) {
            return;
        }
        const showPassword = target.type === "password";
        target.type = showPassword ? "text" : "password";
        toggle.setAttribute("aria-pressed", String(showPassword));
        const label = showPassword ? "Sembunyikan kata sandi" : "Tampilkan kata sandi";
        toggle.setAttribute("aria-label", label);
        toggle.setAttribute("title", label);
    }

    function showAuthMode(mode) {
        const activeMode = AUTH_COPY[mode] ? mode : "login";
        const copy = AUTH_COPY[activeMode];
        resetPasswordVisibility();
        loginForm.hidden = activeMode !== "login";
        registerForm.hidden = activeMode !== "register";
        if (forgotForm) {
            forgotForm.hidden = activeMode !== "forgot";
        }
        if (resetPasswordForm) {
            resetPasswordForm.hidden = activeMode !== "reset";
        }
        if (authTabs) {
            authTabs.hidden = activeMode === "forgot" || activeMode === "reset";
        }
        loginTab.setAttribute("aria-selected", String(activeMode === "login"));
        registerTab.setAttribute("aria-selected", String(activeMode === "register"));
        authTitle.textContent = copy.title;
        authDescription.textContent = copy.description;
        clearMessage(authMessage);
    }

    function disableAuthForms(disabled) {
        [loginForm, registerForm, forgotForm, resetPasswordForm].filter(Boolean).forEach((form) => {
            form.querySelectorAll("input, select, button").forEach((control) => {
                control.disabled = disabled;
            });
        });
    }

    async function handleForgotSubmit(event) {
        event.preventDefault();
        clearMessage(authMessage);
        const email = forgotEmail.value.trim().toLowerCase();
        if (!EMAIL_PATTERN.test(email)) {
            showMessage(authMessage, "Masukkan alamat email yang valid.", "error");
            forgotEmail.focus();
            return;
        }
        const submitButton = forgotForm.querySelector('button[type="submit"]');
        setBusy(submitButton, true, "Mengirim...");
        try {
            const redirectTo = window.location.origin + window.location.pathname;
            const { error } = await db.auth.resetPasswordForEmail(email, { redirectTo });
            if (error) {
                showMessage(authMessage, authErrorText(error), "error");
                return;
            }
            forgotForm.reset();
            showMessage(
                authMessage,
                "Jika alamat tersebut terdaftar, tautan reset kata sandi sudah dikirim ke " + email + ". Periksa inbox atau folder Spam Anda.",
                "success"
            );
        } catch (error) {
            console.error("Reset kata sandi gagal:", error);
            showMessage(authMessage, authErrorText(error), "error");
        } finally {
            setBusy(submitButton, false);
        }
    }

    async function handleResetPasswordSubmit(event) {
        event.preventDefault();
        clearMessage(authMessage);
        const newPassword = resetNewPassword.value;
        const confirmPassword = resetConfirmPassword.value;
        if (newPassword.length < 8) {
            showMessage(authMessage, "Kata sandi baru minimal 8 karakter.", "error");
            resetNewPassword.focus();
            return;
        }
        if (newPassword.length > 72) {
            showMessage(authMessage, "Kata sandi maksimal 72 karakter.", "error");
            resetNewPassword.focus();
            return;
        }
        if (newPassword !== confirmPassword) {
            showMessage(authMessage, "Konfirmasi kata sandi tidak cocok.", "error");
            resetConfirmPassword.focus();
            return;
        }
        const submitButton = resetPasswordForm.querySelector('button[type="submit"]');
        setBusy(submitButton, true, "Menyimpan...");
        try {
            const { error } = await db.auth.updateUser({ password: newPassword });
            if (error) {
                showMessage(authMessage, authErrorText(error), "error");
                return;
            }
            isPasswordRecovery = false;
            resetPasswordForm.reset();
            manualSignOut = true;
            try {
                await db.auth.signOut();
            } catch (error) {
                // Sesi tetap dibersihkan di sisi aplikasi meskipun signOut gagal.
            } finally {
                manualSignOut = false;
            }
            showSignedOut("Kata sandi berhasil diperbarui. Silakan masuk dengan kata sandi baru Anda.", "success");
        } catch (error) {
            console.error("Gagal memperbarui kata sandi:", error);
            showMessage(authMessage, authErrorText(error), "error");
        } finally {
            setBusy(submitButton, false);
        }
    }

    function revokePendingPhoto() {
        if (pendingPhoto && pendingPhoto.url) {
            URL.revokeObjectURL(pendingPhoto.url);
        }
        pendingPhoto = null;
    }

    function resetSummary(prefix) {
        ["Total", "Pending", "Progress", "Done"].forEach((suffix) => {
            const element = $(prefix + suffix);
            if (element) {
                element.textContent = "—";
            }
        });
    }

    function resetProtectedUI() {
        revokePendingPhoto();
        uploadPreview.hidden = true;
        uploadZone.hidden = false;
        previewImage.removeAttribute("src");
        fotoInput.value = "";
        reportForm.reset();
        resetRoomSelect();
        trackingForm.reset();
        [formMessage, trackingMessage, historyMessage, managementMessage, staffSummaryMessage, homeSummaryMessage, usersMessage]
            .forEach(clearMessage);
        trackingReceipt.hidden = true;
        receiptCode.textContent = "";
        lastSubmittedReport = null;
        trackingResult.hidden = true;
        trackingResult.replaceChildren();
        historyList.replaceChildren();
        reportsTableBody.replaceChildren();
        usersTableBody.replaceChildren();
        historyCount.textContent = "0";
        [historyFilter, staffSearch, staffStatusFilter, staffCategoryFilter, userSearch]
            .forEach((control) => {
                control.value = "";
            });
        studentReports = [];
        staffReports = [];
        staffProfiles = new Map();
        usersList = [];
        resetSummary("home");
        resetSummary("staff");
        if (clearDoneReportsButton) {
            clearDoneReportsButton.hidden = true;
            clearDoneReportsButton.disabled = true;
        }
        if (detailDialog.open) {
            detailDialog.close();
        }
        detailBody.replaceChildren();
        if (confirmDialog && confirmDialog.open) {
            confirmDialog.close();
        }
        pendingConfirmAction = null;
    }

    function showSignedOut(message, type) {
        unsubscribeRealtime();
        notifications = [];
        renderNotifications();
        if (notifDropdown) {
            notifDropdown.hidden = true;
            notifBellButton.setAttribute("aria-expanded", "false");
        }
        sessionSequence += 1;
        currentUser = null;
        currentProfile = null;
        currentPage = "";
        appShell.hidden = true;
        authPanel.hidden = false;
        resetProtectedUI();
        if (window.location.hash) {
            history.replaceState(null, "", window.location.pathname + window.location.search);
        }
        showAuthMode("login");
        if (message) {
            showMessage(authMessage, message, type || "info");
        }
        document.title = "Masuk | Pengaduan Fasilitas UNIDA Gontor";
    }

    async function applySession(session) {
        if (!session || !session.user) {
            showSignedOut();
            return;
        }
        const sequence = ++sessionSequence;
        const user = session.user;

        let profile = null;
        try {
            const { data, error } = await db
                .from("profiles")
                .select("id, full_name, email, role")
                .eq("id", user.id)
                .maybeSingle();
            if (error) {
                throw error;
            }
            profile = data;
        } catch (error) {
            console.error("Gagal memuat profil:", error);
            if (sequence !== sessionSequence) {
                return;
            }
            await db.auth.signOut().catch(() => {});
            if (sequence === sessionSequence) {
                showSignedOut("Profil akun gagal dimuat. " + errorText(error), "error");
            }
            return;
        }

        if (sequence !== sessionSequence) {
            return;
        }
        if (!profile) {
            await db.auth.signOut().catch(() => {});
            if (sequence === sessionSequence) {
                showSignedOut(
                    "Profil akun belum tersedia di tabel profiles. Jalankan seluruh isi supabase.sql terbaru di Supabase SQL Editor, lalu login kembali.",
                    "error"
                );
            }
            return;
        }
        if (!ROLE_LABELS[profile.role]) {
            await db.auth.signOut().catch(() => {});
            if (sequence === sessionSequence) {
                showSignedOut("Peran akun tidak dikenali. Hubungi admin kampus.", "error");
            }
            return;
        }

        currentUser = user;
        currentProfile = profile;
        enterApp();
    }

    function enterApp() {
        const profile = currentProfile;
        const role = profile.role;
        const displayName = profile.full_name || profile.email || "Pengguna";

        authPanel.hidden = true;
        appShell.hidden = false;
        clearMessage(authMessage);

        accountName.textContent = displayName;
        accountRole.textContent = ROLE_LABELS[role];
        accountAvatar.textContent = getInitials(displayName);
        const firstName = displayName.split(/\s+/)[0] || displayName;
        homeGreeting.textContent = firstName.charAt(0).toUpperCase() + firstName.slice(1);

        document.querySelectorAll("#mainNav [data-nav]").forEach((button) => {
            const page = button.dataset.nav;
            if (Object.prototype.hasOwnProperty.call(PAGE_ACCESS, page)) {
                button.hidden = !isPageAllowed(page, role);
            }
        });

        const requested = window.location.hash.replace(/^#\/?/, "");
        const initialPage = isPageAllowed(requested, role) ? requested : defaultPageForRole(role);
        navigateTo(initialPage, { replace: true });
        loadNotifications();
        updateBrowserNotifButton();
        subscribeRealtime(profile);
    }

    async function handleLoginSubmit(event) {
        event.preventDefault();
        clearMessage(authMessage);

        const email = loginEmail.value.trim().toLowerCase();
        const password = loginPassword.value;
        if (!EMAIL_PATTERN.test(email)) {
            showMessage(authMessage, "Masukkan alamat email yang valid.", "error");
            loginEmail.focus();
            return;
        }
        if (!password) {
            showMessage(authMessage, "Masukkan kata sandi Anda.", "error");
            loginPassword.focus();
            return;
        }

        const submitButton = loginForm.querySelector('button[type="submit"]');
        setBusy(submitButton, true, "Memeriksa...");
        try {
            const { data, error } = await db.auth.signInWithPassword({ email, password });
            if (error) {
                showMessage(authMessage, authErrorText(error), "error");
                return;
            }
            loginForm.reset();
            await applySession(data.session);
        } catch (error) {
            console.error("Login gagal:", error);
            showMessage(authMessage, authErrorText(error), "error");
        } finally {
            setBusy(submitButton, false);
        }
    }

    function validateRegistration(values) {
        if (values.fullName.length < 2) {
            return { message: "Nama lengkap minimal 2 karakter.", field: registerName };
        }
        if (values.fullName.length > 120) {
            return { message: "Nama lengkap maksimal 120 karakter.", field: registerName };
        }
        if (!EMAIL_PATTERN.test(values.email) || !values.email.endsWith("@gmail.com")) {
            return { message: "Gunakan alamat Gmail yang berakhiran @gmail.com untuk mendaftar.", field: registerEmail };
        }
        if (values.email.slice(0, values.email.indexOf("@")).length < 6) {
            return {
                message: "Nama pengguna Gmail (bagian sebelum @gmail.com) minimal 6 karakter menurut validasi Supabase Auth. Contoh: nama.anda@gmail.com.",
                field: registerEmail
            };
        }
        if (!["mahasiswa", "dosen"].includes(values.role)) {
            return {
                message: "Pendaftaran mandiri hanya untuk peran Mahasiswa atau Dosen. Peran Admin & Petugas diberikan oleh admin kampus.",
                field: registerRole
            };
        }
        if (values.password.length < 8) {
            return { message: "Kata sandi minimal 8 karakter.", field: registerPassword };
        }
        if (values.password.length > 72) {
            return { message: "Kata sandi maksimal 72 karakter.", field: registerPassword };
        }
        return null;
    }

    async function handleRegisterSubmit(event) {
        event.preventDefault();
        clearMessage(authMessage);

        const values = {
            fullName: registerName.value.trim().replace(/\s+/g, " "),
            email: registerEmail.value.trim().toLowerCase(),
            role: registerRole.value,
            password: registerPassword.value
        };
        const validationError = validateRegistration(values);
        if (validationError) {
            showMessage(authMessage, validationError.message, "error");
            validationError.field.focus();
            return;
        }

        const submitButton = registerForm.querySelector('button[type="submit"]');
        setBusy(submitButton, true, "Mendaftarkan akun...");
        try {
            const { data, error } = await db.auth.signUp({
                email: values.email,
                password: values.password,
                options: { data: { full_name: values.fullName, role: values.role } }
            });
            if (error) {
                showMessage(authMessage, authErrorText(error), "error");
                return;
            }
            registerForm.reset();
            if (data.session) {
                await applySession(data.session);
                return;
            }
            const alreadyExists = Array.isArray(data.user && data.user.identities) && data.user.identities.length === 0;
            showAuthMode("login");
            showMessage(
                authMessage,
                alreadyExists
                    ? "Email ini sudah terdaftar. Silakan masuk menggunakan kata sandi Anda, atau periksa email konfirmasi di Gmail."
                    : "Pendaftaran berhasil diproses. Buka inbox Gmail Anda untuk mengonfirmasi akun, lalu masuk. Jika email tidak diterima, periksa folder Spam atau gunakan akun resmi kampus.",
                alreadyExists ? "info" : "success"
            );
        } catch (error) {
            console.error("Pendaftaran gagal:", error);
            showMessage(authMessage, authErrorText(error), "error");
        } finally {
            setBusy(submitButton, false);
        }
    }

    async function handleLogout() {
        setBusy(logoutButton, true, "Keluar...");
        manualSignOut = true;
        try {
            const { error } = await db.auth.signOut();
            if (error) {
                console.warn("Logout Supabase:", error);
            }
        } catch (error) {
            console.warn("Logout Supabase gagal:", error);
        } finally {
            manualSignOut = false;
            setBusy(logoutButton, false);
            showSignedOut("Anda telah keluar dari portal.", "info");
        }
    }

    // =====================================================================
    // 4. NAVIGASI HALAMAN
    // =====================================================================
    function defaultPageForRole(role) {
        return role === "admin" ? "kelola" : "beranda";
    }

    function isPageAllowed(page, role) {
        return Array.isArray(PAGE_ACCESS[page]) && PAGE_ACCESS[page].includes(role);
    }

    function showPage(page) {
        document.querySelectorAll(".page").forEach((section) => {
            section.hidden = section.dataset.page !== page;
        });
        document.querySelectorAll("#mainNav [data-nav]").forEach((button) => {
            if (button.dataset.nav === page) {
                button.setAttribute("aria-current", "page");
            } else {
                button.removeAttribute("aria-current");
            }
        });
    }

    function navigateTo(requestedPage, options) {
        if (!currentProfile) {
            return;
        }
        const settings = options || {};
        const role = currentProfile.role;
        const page = isPageAllowed(requestedPage, role) ? requestedPage : defaultPageForRole(role);
        currentPage = page;
        showPage(page);

        const hash = "#" + page;
        if (settings.replace) {
            if (window.location.hash !== hash) {
                history.replaceState(null, "", hash);
            }
        } else if (window.location.hash !== hash) {
            history.pushState(null, "", hash);
        }

        document.title = PAGE_TITLES[page] + " | Pengaduan Fasilitas UNIDA Gontor";
        window.scrollTo(0, 0);
        loadPage(page);
    }

    async function loadPage(page) {
        const loaders = {
            beranda: loadStudentSummary,
            riwayat: loadStudentReports,
            kelola: () => Promise.all([loadStaffSummary(), loadStaffReports()]),
            pengguna: loadUsers
        };
        const loader = loaders[page];
        if (loader) {
            await loader();
        }
    }

    // =====================================================================
    // 5. RINGKASAN LAPORAN (RPC get_pengaduan_summary)
    // =====================================================================
    async function fetchSummary() {
        const { data, error } = await db.rpc("get_pengaduan_summary");
        if (error) {
            throw error;
        }
        const row = Array.isArray(data) ? data[0] : data;
        return {
            total: Number(row && row.total) || 0,
            pending: Number(row && row.pending) || 0,
            progress: Number(row && row.in_progress) || 0,
            completed: Number(row && row.completed) || 0
        };
    }

    function renderSummary(prefix, summary) {
        $(prefix + "Total").textContent = formatNumber(summary.total);
        $(prefix + "Pending").textContent = formatNumber(summary.pending);
        $(prefix + "Progress").textContent = formatNumber(summary.progress);
        $(prefix + "Done").textContent = formatNumber(summary.completed);
    }

    async function loadSummary(prefix, page, messageElement) {
        clearMessage(messageElement);
        try {
            const summary = await fetchSummary();
            if (!currentProfile || currentPage !== page) {
                return;
            }
            renderSummary(prefix, summary);
        } catch (error) {
            console.error("Gagal memuat ringkasan laporan:", error);
            if (currentProfile && currentPage === page) {
                resetSummary(prefix);
                showMessage(messageElement, "Ringkasan belum dapat dimuat. " + errorText(error), "error");
            }
        }
    }

    function loadStudentSummary() {
        return loadSummary("home", "beranda", homeSummaryMessage);
    }

    function loadStaffSummary() {
        return loadSummary("staff", "kelola", staffSummaryMessage);
    }

    // =====================================================================
    // 6. FORMULIR PENGADUAN DAN UPLOAD FOTO
    // =====================================================================
    function resetRoomSelect() {
        ruanganSelect.replaceChildren(new Option("Pilih lantai terlebih dahulu", "", true, true));
        ruanganSelect.disabled = true;
    }

    function updateRoomOptions(selectedRoom) {
        const floor = lantaiSelect.value;
        const rooms = roomNumbersForFloor(floor);
        ruanganSelect.replaceChildren(new Option(floor ? "Pilih nomor ruangan" : "Pilih lantai terlebih dahulu", "", true, true));
        if (rooms.length === 0) {
            ruanganSelect.disabled = true;
            return;
        }
        rooms.forEach((room) => ruanganSelect.add(new Option(room, room)));
        ruanganSelect.disabled = false;
        if (selectedRoom && rooms.includes(selectedRoom)) {
            ruanganSelect.value = selectedRoom;
        }
    }

    function clearPhotoSelection() {
        revokePendingPhoto();
        fotoInput.value = "";
        previewImage.removeAttribute("src");
        previewName.textContent = "";
        previewSize.textContent = "";
        uploadPreview.hidden = true;
        uploadZone.hidden = false;
    }

    function validatePhotoFile(file) {
        if (!file) {
            return null;
        }
        const type = String(file.type || "").toLowerCase();
        if (!ALLOWED_PHOTO_TYPES.includes(type)) {
            return "Format foto tidak didukung. Gunakan JPG, PNG, atau WEBP.";
        }
        if (file.size <= 0) {
            return "File foto kosong. Pilih foto lain.";
        }
        if (file.size > MAX_PHOTO_SIZE) {
            return "Ukuran foto " + formatFileSize(file.size) + " melebihi batas maksimal 2 MB. Pilih foto yang lebih kecil.";
        }
        return null;
    }

    function photoMeta(file) {
        const types = {
            "image/jpeg": { ext: "jpg", label: "JPG" },
            "image/png": { ext: "png", label: "PNG" },
            "image/webp": { ext: "webp", label: "WEBP" }
        };
        return types[file.type] || { ext: "jpg", label: "Gambar" };
    }

    function handlePhotoFile(file) {
        clearMessage(formMessage);
        if (!file) {
            return;
        }
        const validationError = validatePhotoFile(file);
        if (validationError) {
            fotoInput.value = "";
            showMessage(formMessage, validationError, "error");
            return;
        }
        revokePendingPhoto();
        const objectUrl = URL.createObjectURL(file);
        pendingPhoto = { file, url: objectUrl };
        previewImage.src = objectUrl;
        previewImage.alt = "Pratinjau " + file.name;
        previewName.textContent = file.name;
        previewSize.textContent = formatFileSize(file.size) + " · " + photoMeta(file).label;
        uploadZone.hidden = true;
        uploadPreview.hidden = false;
    }

    function validateReport(values) {
        if (!CATEGORIES.includes(values.kategori)) {
            return { message: "Pilih jenis gangguan terlebih dahulu.", field: kategoriSelect };
        }
        if (values.gedung !== BUILDING) {
            return { message: "Gedung tidak valid. Gunakan Gedung Utama.", field: gedungInput };
        }
        if (!FLOORS.includes(values.lantai)) {
            return { message: "Pilih lantai terlebih dahulu.", field: lantaiSelect };
        }
        if (!roomNumbersForFloor(values.lantai).includes(values.ruangan)) {
            return { message: "Pilih nomor ruangan terlebih dahulu.", field: ruanganSelect };
        }
        if (values.keterangan.length < 10) {
            return { message: "Uraian gangguan minimal 10 karakter agar petugas memahami kondisi kerusakan.", field: keteranganInput };
        }
        if (values.keterangan.length > 2000) {
            return { message: "Uraian gangguan maksimal 2.000 karakter.", field: keteranganInput };
        }
        return null;
    }

    async function uploadReportPhoto(file) {
        const path = currentUser.id + "/" + Date.now() + "-" + randomId() + "." + photoMeta(file).ext;
        const { error } = await db.storage
            .from(STORAGE_BUCKET)
            .upload(path, file, { contentType: file.type, cacheControl: "3600", upsert: false });
        if (error) {
            throw error;
        }
        const { data } = db.storage.from(STORAGE_BUCKET).getPublicUrl(path);
        const photoUrl = data && data.publicUrl ? data.publicUrl : null;
        if (!photoUrl) {
            throw new Error("URL publik foto tidak dapat dibuat.");
        }
        return { path, photoUrl };
    }

    async function discardUploadedPhoto(path) {
        if (!path) {
            return;
        }
        try {
            const result = await db.storage.from(STORAGE_BUCKET).remove([path]);
            if (result && result.error) {
                console.warn("Gagal membersihkan foto yatim:", result.error);
            }
        } catch (error) {
            console.warn("Gagal membersihkan foto yatim:", error);
        }
    }

    async function handleReportSubmit(event) {
        event.preventDefault();
        clearMessage(formMessage);
        trackingReceipt.hidden = true;
        lastSubmittedReport = null;

        const values = {
            kategori: kategoriSelect.value,
            gedung: gedungInput.value.trim(),
            lantai: lantaiSelect.value,
            ruangan: ruanganSelect.value,
            keterangan: keteranganInput.value.trim()
        };
        const validationError = validateReport(values);
        if (validationError) {
            showMessage(formMessage, validationError.message, "error");
            if (validationError.field) {
                validationError.field.focus();
            }
            return;
        }
        if (pendingPhoto) {
            const photoError = validatePhotoFile(pendingPhoto.file);
            if (photoError) {
                showMessage(formMessage, photoError, "error");
                return;
            }
        }
        if (!currentUser) {
            showSignedOut("Sesi Anda telah berakhir. Silakan masuk kembali.", "error");
            return;
        }

        setBusy(reportSubmitButton, true, pendingPhoto ? "Mengunggah foto & mengirim..." : "Mengirim laporan...");
        let uploadedPath = null;
        try {
            let photoUrl = null;
            if (pendingPhoto) {
                const uploaded = await uploadReportPhoto(pendingPhoto.file);
                uploadedPath = uploaded.path;
                photoUrl = uploaded.photoUrl;
            }

            const { data: inserted, error: insertError } = await db
                .from("pengaduan")
                .insert({
                    user_id: currentUser.id,
                    kategori: values.kategori,
                    gedung: BUILDING,
                    lantai: values.lantai,
                    ruangan: values.ruangan,
                    keterangan: values.keterangan,
                    foto: photoUrl,
                    status: "Menunggu"
                })
                .select(REPORT_COLUMNS)
                .single();

            if (insertError) {
                await discardUploadedPhoto(uploadedPath);
                throw insertError;
            }

            lastSubmittedReport = inserted;
            reportForm.reset();
            clearPhotoSelection();
            resetRoomSelect();
            receiptCode.textContent = inserted.id;
            trackingCodeInput.value = inserted.id;
            clearMessage(trackingMessage);
            trackingResult.hidden = true;
            trackingResult.replaceChildren();
            trackingReceipt.hidden = false;
            showMessage(formMessage, "Laporan berhasil dikirim. Simpan kode pelacakan Anda untuk memeriksa status.", "success");
            trackingReceipt.scrollIntoView({ behavior: "smooth", block: "nearest" });
        } catch (error) {
            console.error("Gagal mengirim laporan:", error);
            showMessage(formMessage, "Laporan gagal dikirim. " + errorText(error), "error");
        } finally {
            setBusy(reportSubmitButton, false);
        }
    }

    // =====================================================================
    // 7. RIWAYAT DAN PELACAKAN (Mahasiswa/Dosen)
    // =====================================================================
    async function loadStudentReports() {
        if (!currentUser) {
            return;
        }
        clearMessage(historyMessage);
        refreshHistoryButton.disabled = true;
        try {
            const { data, error } = await db
                .from("pengaduan")
                .select(REPORT_COLUMNS)
                .eq("user_id", currentUser.id)
                .order("created_at", { ascending: false });
            if (error) {
                throw error;
            }
            if (!currentProfile || currentPage !== "riwayat") {
                return;
            }
            studentReports = Array.isArray(data) ? data : [];
            renderStudentReports();
        } catch (error) {
            console.error("Gagal memuat riwayat laporan:", error);
            if (currentProfile && currentPage === "riwayat") {
                showMessage(historyMessage, "Riwayat laporan belum dapat dimuat. " + errorText(error), "error");
            }
        } finally {
            refreshHistoryButton.disabled = false;
        }
    }

    function renderStudentReports() {
        const filter = historyFilter.value;
        const filtered = filter ? studentReports.filter((report) => report.status === filter) : studentReports;
        historyCount.textContent = String(filtered.length);
        historyList.replaceChildren();

        if (filtered.length === 0) {
            const empty = el("div", "empty-state");
            empty.appendChild(el("strong", "", filter ? "Tidak ada laporan dengan status " + filter + "." : "Belum ada laporan yang dikirim."));
            empty.appendChild(el("p", "", "Mulai laporkan gangguan listrik atau fasilitas di sekitar Anda agar segera ditindaklanjuti petugas."));
            const button = el("button", "btn btn-primary", "Buat laporan baru");
            button.type = "button";
            button.dataset.nav = "ajukan";
            empty.appendChild(button);
            historyList.appendChild(empty);
            return;
        }

        filtered.forEach((report) => {
            const card = el("article", "report-card");
            const main = el("div", "report-card-main");

            const head = el("div", "report-card-head");
            const headingWrap = el("div");
            headingWrap.appendChild(el("span", "report-cat", "Pengaduan fasilitas"));
            headingWrap.appendChild(el("h3", "", report.kategori));
            head.appendChild(headingWrap);
            head.appendChild(statusBadge(report.status));
            main.appendChild(head);

            main.appendChild(el("p", "report-loc", locationText(report)));
            main.appendChild(el("p", "report-desc", truncate(report.keterangan, 170)));

            const foot = el("div", "report-card-foot");
            const meta = el("div", "report-meta");
            meta.appendChild(el("span", "", "Dikirim " + formatDateTime(report.created_at)));
            meta.appendChild(el("span", "", "Diperbarui " + formatDateTime(report.updated_at)));
            foot.appendChild(meta);

            const detailButton = el("button", "btn btn-secondary btn-small", "Lihat detail");
            detailButton.type = "button";
            detailButton.addEventListener("click", () => openReportDetail(report));
            foot.appendChild(detailButton);
            main.appendChild(foot);

            card.appendChild(main);
            const thumb = makeThumb(report, "Foto bukti " + report.kategori);
            if (thumb) {
                const media = el("div", "report-card-media");
                media.appendChild(thumb);
                card.appendChild(media);
            }
            historyList.appendChild(card);
        });
    }

    function renderTrackingResult(report) {
        trackingResult.replaceChildren();
        const card = el("div", "tracking-result-card");
        const info = el("div", "tracking-result-info");
        const titleRow = el("div", "tracking-result-title");
        titleRow.appendChild(el("strong", "", report.kategori));
        titleRow.appendChild(statusBadge(report.status));
        info.appendChild(titleRow);
        info.appendChild(el("p", "", locationText(report)));
        info.appendChild(el("p", "muted", "Kode pelacakan: " + report.id));
        info.appendChild(el("p", "muted", "Pembaruan terakhir: " + formatDateTime(report.updated_at)));

        const button = el("button", "btn btn-primary btn-small", "Lihat detail");
        button.type = "button";
        button.addEventListener("click", () => openReportDetail(report));

        card.appendChild(info);
        card.appendChild(button);
        trackingResult.appendChild(card);
        trackingResult.hidden = false;
    }

    async function lookupTracking(code) {
        clearMessage(trackingMessage);
        trackingResult.hidden = true;
        trackingResult.replaceChildren();

        const trimmed = String(code || "").trim();
        if (!UUID_PATTERN.test(trimmed)) {
            showMessage(
                trackingMessage,
                "Format kode pelacakan tidak valid. Kode berupa UUID, contoh: 8f14e45f-ceea-467a-9c1c-1a2b3c4d5e6f.",
                "error"
            );
            trackingCodeInput.focus();
            return;
        }

        const submitButton = trackingForm.querySelector('button[type="submit"]');
        setBusy(submitButton, true, "Memeriksa...");
        try {
            const { data, error } = await db
                .from("pengaduan")
                .select(REPORT_COLUMNS)
                .eq("id", trimmed)
                .maybeSingle();
            if (error) {
                if (String(error.code || "") === "22P02") {
                    throw new Error("Format kode pelacakan tidak valid.");
                }
                throw error;
            }
            if (!data) {
                showMessage(trackingMessage, "Laporan tidak ditemukan atau bukan milik akun Anda.", "error");
                return;
            }
            renderTrackingResult(data);
            showMessage(trackingMessage, "Laporan ditemukan. Status saat ini: " + data.status + ".", "success");
        } catch (error) {
            console.error("Gagal memeriksa status laporan:", error);
            showMessage(trackingMessage, "Status belum dapat diperiksa. " + errorText(error), "error");
        } finally {
            setBusy(submitButton, false);
        }
    }

    // =====================================================================
    // 8. KELOLA LAPORAN (Petugas/Admin)
    // =====================================================================
    function reporterProfile(report) {
        return report && report.user_id ? staffProfiles.get(report.user_id) || null : null;
    }

    function setTableMessage(tbody, colSpan, text) {
        const row = document.createElement("tr");
        const cell = document.createElement("td");
        cell.colSpan = colSpan;
        cell.className = "empty-cell";
        cell.dataset.label = "";
        cell.textContent = text;
        row.appendChild(cell);
        tbody.appendChild(row);
    }

    async function loadStaffReports() {
        clearMessage(managementMessage);
        refreshReportsButton.disabled = true;
        try {
            const { data, error } = await db
                .from("pengaduan")
                .select(REPORT_COLUMNS)
                .order("created_at", { ascending: false });
            if (error) {
                throw error;
            }
            if (!currentProfile || currentPage !== "kelola") {
                return;
            }
            staffReports = Array.isArray(data) ? data : [];

            const ids = Array.from(new Set(staffReports.map((report) => report.user_id).filter(Boolean)));
            const profiles = new Map();
            if (ids.length > 0) {
                const { data: profileRows, error: profileError } = await db
                    .from("profiles")
                    .select("id, full_name, email, role")
                    .in("id", ids);
                if (profileError) {
                    console.warn("Profil pelapor tidak dapat dimuat:", profileError);
                } else {
                    (profileRows || []).forEach((profile) => profiles.set(profile.id, profile));
                }
            }
            if (!currentProfile || currentPage !== "kelola") {
                return;
            }
            staffProfiles = profiles;
            renderStaffReports();
        } catch (error) {
            console.error("Gagal memuat daftar laporan:", error);
            if (currentProfile && currentPage === "kelola") {
                showMessage(managementMessage, "Daftar laporan belum dapat dimuat. " + errorText(error), "error");
            }
        } finally {
            refreshReportsButton.disabled = false;
        }
    }

    function buildStaffRow(report) {
        const row = document.createElement("tr");

        // Pelapor
        const reporterCell = document.createElement("td");
        reporterCell.dataset.label = "Pelapor";
        const profile = reporterProfile(report);
        const reporterWrap = el("div", "reporter-cell");
        reporterWrap.appendChild(el("strong", "", profile ? (profile.full_name || "Pengguna Kampus") : "Pengguna Kampus"));
        const fallbackId = report.user_id ? "ID: " + report.user_id.slice(0, 8) + "…" : "-";
        reporterWrap.appendChild(el("small", "", profile && profile.email ? profile.email : fallbackId));
        reporterCell.appendChild(reporterWrap);
        row.appendChild(reporterCell);

        // Gangguan & lokasi
        const issueCell = document.createElement("td");
        issueCell.dataset.label = "Gangguan & Lokasi";
        const issueWrap = el("div", "report-cell");
        issueWrap.appendChild(el("strong", "", report.kategori));
        issueWrap.appendChild(el("small", "", locationText(report)));
        issueCell.appendChild(issueWrap);
        row.appendChild(issueCell);

        // Uraian
        const descriptionCell = document.createElement("td");
        descriptionCell.dataset.label = "Uraian";
        const description = el("span", "description-text", truncate(report.keterangan, 120));
        description.title = report.keterangan || "";
        descriptionCell.appendChild(description);
        row.appendChild(descriptionCell);

        // Bukti
        const proofCell = document.createElement("td");
        proofCell.dataset.label = "Bukti";
        proofCell.appendChild(makeThumb(report, "Foto bukti " + report.kategori) || el("span", "muted", "—"));
        row.appendChild(proofCell);

        // Status
        const statusCell = document.createElement("td");
        statusCell.dataset.label = "Status";
        const statusSelect = document.createElement("select");
        statusSelect.className = "status-select";
        statusSelect.setAttribute("aria-label", "Status laporan " + report.kategori + " ruang " + report.ruangan);
        STATUSES.forEach((status) => statusSelect.add(new Option(status, status)));
        statusSelect.value = STATUSES.includes(report.status) ? report.status : "Menunggu";
        statusCell.appendChild(statusSelect);
        row.appendChild(statusCell);

        // Waktu
        const timeCell = document.createElement("td");
        timeCell.dataset.label = "Waktu Laporan";
        timeCell.textContent = formatDateTime(report.created_at);
        row.appendChild(timeCell);

        // Aksi
        const actionCell = document.createElement("td");
        actionCell.dataset.label = "Aksi";
        const actions = el("div", "row-actions");
        const saveButton = el("button", "btn btn-primary btn-small", "Simpan status");
        saveButton.type = "button";
        saveButton.disabled = statusSelect.value === report.status;
        statusSelect.addEventListener("change", () => {
            saveButton.disabled = statusSelect.value === report.status;
        });
        saveButton.addEventListener("click", () => updateReportStatus(report.id, statusSelect.value, saveButton));

        const detailButton = el("button", "btn btn-secondary btn-small", "Detail");
        detailButton.type = "button";
        detailButton.addEventListener("click", () => openReportDetail(report, profile));

        actions.appendChild(saveButton);
        actions.appendChild(detailButton);
        if (report.status === "Selesai") {
            const deleteButton = el("button", "btn btn-danger btn-small", "Hapus");
            deleteButton.type = "button";
            deleteButton.addEventListener("click", () => promptDeleteReport(report));
            actions.appendChild(deleteButton);
        }
        actionCell.appendChild(actions);
        row.appendChild(actionCell);
        return row;
    }

    function extractStoragePath(photoUrl) {
        if (!isHttpUrl(photoUrl)) {
            return null;
        }
        const marker = "/storage/v1/object/public/" + STORAGE_BUCKET + "/";
        const index = photoUrl.indexOf(marker);
        if (index === -1) {
            return null;
        }
        const path = photoUrl.slice(index + marker.length).split("?")[0];
        return path ? decodeURIComponent(path) : null;
    }

    async function deleteStoragePhotos(reports) {
        const paths = reports.map((r) => extractStoragePath(r.foto)).filter(Boolean);
        if (paths.length === 0) {
            return;
        }
        try {
            const { error } = await db.storage.from(STORAGE_BUCKET).remove(paths);
            if (error) {
                console.warn("Sebagian foto bukti gagal dihapus dari Storage:", error);
            }
        } catch (error) {
            console.warn("Gagal menghapus foto bukti dari Storage:", error);
        }
    }

    function updateClearDoneButton() {
        if (!clearDoneReportsButton) {
            return;
        }
        const doneCount = staffReports.filter((r) => r.status === "Selesai").length;
        clearDoneReportsButton.hidden = doneCount === 0;
        clearDoneReportsButton.disabled = doneCount === 0;
        clearDoneReportsButton.textContent = doneCount > 0
            ? "Bersihkan yang Selesai (" + doneCount + ")"
            : "Bersihkan yang Selesai";
    }

    function promptDeleteReport(report) {
        openConfirmDialog({
            eyebrow: "Hapus Laporan Selesai",
            title: "Hapus laporan ini?",
            message: "Laporan \"" + report.kategori + "\" di " + locationText(report) + " beserta foto buktinya akan dihapus permanen.",
            confirmLabel: "Ya, Hapus",
            onConfirm: async (okButton) => {
                clearMessage(managementMessage);
                setBusy(okButton, true, "Menghapus...");
                try {
                    const { error } = await db.from("pengaduan").delete().eq("id", report.id);
                    if (error) {
                        throw error;
                    }
                    await deleteStoragePhotos([report]);
                    confirmDialog.close();
                    await Promise.all([loadStaffReports(), loadStaffSummary()]);
                    showMessage(managementMessage, "Laporan selesai berhasil dihapus.", "success");
                } catch (error) {
                    console.error("Gagal menghapus laporan:", error);
                    confirmDialog.close();
                    showMessage(managementMessage, "Laporan gagal dihapus. " + errorText(error), "error");
                } finally {
                    setBusy(okButton, false);
                }
            }
        });
    }

    function promptClearDoneReports() {
        const doneReports = staffReports.filter((r) => r.status === "Selesai");
        if (doneReports.length === 0) {
            return;
        }
        openConfirmDialog({
            eyebrow: "Bersihkan Laporan Selesai",
            title: "Hapus " + doneReports.length + " laporan selesai?",
            message: "Seluruh " + doneReports.length + " laporan berstatus \"Selesai\" beserta foto buktinya akan dihapus permanen. Laporan aktif (Menunggu/Diproses) tidak akan terpengaruh.",
            confirmLabel: "Ya, Bersihkan Semua",
            onConfirm: async (okButton) => {
                clearMessage(managementMessage);
                setBusy(okButton, true, "Menghapus...");
                try {
                    const ids = doneReports.map((r) => r.id);
                    const { error } = await db.from("pengaduan").delete().in("id", ids);
                    if (error) {
                        throw error;
                    }
                    await deleteStoragePhotos(doneReports);
                    confirmDialog.close();
                    await Promise.all([loadStaffReports(), loadStaffSummary()]);
                    showMessage(managementMessage, doneReports.length + " laporan selesai berhasil dibersihkan.", "success");
                } catch (error) {
                    console.error("Gagal membersihkan laporan selesai:", error);
                    confirmDialog.close();
                    showMessage(managementMessage, "Laporan selesai gagal dibersihkan. " + errorText(error), "error");
                } finally {
                    setBusy(okButton, false);
                }
            }
        });
    }

    function renderStaffReports() {
        updateClearDoneButton();
        const keyword = staffSearch.value.trim().toLowerCase();
        const statusFilter = staffStatusFilter.value;
        const categoryFilter = staffCategoryFilter.value;

        const filtered = staffReports.filter((report) => {
            if (statusFilter && report.status !== statusFilter) {
                return false;
            }
            if (categoryFilter && report.kategori !== categoryFilter) {
                return false;
            }
            if (!keyword) {
                return true;
            }
            const profile = reporterProfile(report);
            return [
                report.id,
                report.kategori,
                report.gedung,
                report.lantai,
                report.ruangan,
                report.keterangan,
                report.status,
                profile ? profile.full_name : "",
                profile ? profile.email : ""
            ].join(" ").toLowerCase().includes(keyword);
        });

        reportsTableBody.replaceChildren();
        if (filtered.length === 0) {
            setTableMessage(
                reportsTableBody,
                7,
                staffReports.length === 0
                    ? "Belum ada laporan yang masuk."
                    : "Tidak ada laporan yang sesuai dengan filter pencarian."
            );
            return;
        }
        filtered.forEach((report) => reportsTableBody.appendChild(buildStaffRow(report)));
    }

    async function updateReportStatus(id, status, button) {
        if (!STATUSES.includes(status)) {
            showMessage(managementMessage, "Status laporan tidak valid.", "error");
            return;
        }
        clearMessage(managementMessage);
        setBusy(button, true, "Menyimpan...");
        try {
            const { error } = await db
                .from("pengaduan")
                .update({ status })
                .eq("id", id)
                .select("id, status, updated_at")
                .single();
            if (error) {
                throw error;
            }
            await Promise.all([loadStaffReports(), loadStaffSummary()]);
            showMessage(managementMessage, "Status laporan berhasil diperbarui menjadi \"" + status + "\".", "success");
        } catch (error) {
            console.error("Gagal memperbarui status laporan:", error);
            showMessage(managementMessage, "Status laporan gagal diperbarui. " + errorText(error), "error");
        } finally {
            setBusy(button, false);
        }
    }

    // =====================================================================
    // 9. KELOLA PENGGUNA (Admin)
    // =====================================================================
    async function loadUsers() {
        clearMessage(usersMessage);
        refreshUsersButton.disabled = true;
        try {
            const { data, error } = await db
                .from("profiles")
                .select("id, full_name, email, role, created_at")
                .order("created_at", { ascending: true });
            if (error) {
                throw error;
            }
            if (!currentProfile || currentPage !== "pengguna") {
                return;
            }
            usersList = Array.isArray(data) ? data : [];
            renderUsers();
        } catch (error) {
            console.error("Gagal memuat daftar pengguna:", error);
            if (currentProfile && currentPage === "pengguna") {
                showMessage(usersMessage, "Daftar akun belum dapat dimuat. " + errorText(error), "error");
            }
        } finally {
            refreshUsersButton.disabled = false;
        }
    }

    function buildUserRow(user) {
        const isSelf = Boolean(currentProfile && user.id === currentProfile.id);
        const row = document.createElement("tr");

        const nameCell = document.createElement("td");
        nameCell.dataset.label = "Nama";
        const nameWrap = el("div", "reporter-cell");
        nameWrap.appendChild(el("strong", "", user.full_name || "Pengguna Kampus"));
        if (isSelf) {
            nameWrap.appendChild(el("small", "", "Akun Anda"));
        }
        nameCell.appendChild(nameWrap);
        row.appendChild(nameCell);

        const emailCell = document.createElement("td");
        emailCell.dataset.label = "Email";
        emailCell.textContent = user.email || "-";
        row.appendChild(emailCell);

        const roleCell = document.createElement("td");
        roleCell.dataset.label = "Peran";
        const roleSelect = document.createElement("select");
        roleSelect.className = "status-select";
        roleSelect.setAttribute("aria-label", "Peran akun " + (user.full_name || user.email || user.id));
        Object.keys(ROLE_LABELS).forEach((roleValue) => roleSelect.add(new Option(ROLE_LABELS[roleValue], roleValue)));
        roleSelect.value = ROLE_LABELS[user.role] ? user.role : "mahasiswa";
        roleSelect.disabled = isSelf;
        roleCell.appendChild(roleSelect);
        row.appendChild(roleCell);

        const actionCell = document.createElement("td");
        actionCell.dataset.label = "Aksi";
        const actions = el("div", "row-actions");
        const initialRole = roleSelect.value;
        const saveButton = el("button", "btn btn-primary btn-small", isSelf ? "Akun Anda" : "Simpan peran");
        saveButton.type = "button";
        saveButton.disabled = isSelf || roleSelect.value === initialRole;
        if (!isSelf) {
            roleSelect.addEventListener("change", () => {
                saveButton.disabled = roleSelect.value === initialRole;
            });
            saveButton.addEventListener("click", () => updateUserRole(user.id, roleSelect.value, saveButton));
        }
        actions.appendChild(saveButton);
        if (!isSelf) {
            const deleteButton = el("button", "btn btn-danger btn-small", "Hapus");
            deleteButton.type = "button";
            deleteButton.addEventListener("click", () => promptDeleteUser(user));
            actions.appendChild(deleteButton);
        }
        actionCell.appendChild(actions);
        row.appendChild(actionCell);
        return row;
    }

    function openConfirmDialog(options) {
        if (!confirmDialog) {
            return;
        }
        confirmEyebrow.textContent = options.eyebrow || "Konfirmasi";
        confirmTitle.textContent = options.title || "Apakah Anda yakin?";
        confirmMessage.textContent = options.message || "";
        confirmOkButton.textContent = options.confirmLabel || "Ya, Hapus";
        pendingConfirmAction = options.onConfirm || null;
        if (!confirmDialog.open) {
            confirmDialog.showModal();
        }
    }

    function promptDeleteUser(user) {
        const displayName = user.full_name || "Pengguna Kampus";
        const displayEmail = user.email || "-";
        openConfirmDialog({
            eyebrow: "Hapus Pengguna",
            title: "Hapus akun pengguna?",
            message: "Anda akan menghapus akun \"" + displayName + "\" (" + displayEmail + ") secara permanen dari portal. Riwayat laporan yang pernah dibuat akan tetap tersimpan tanpa identitas pelapor.",
            confirmLabel: "Ya, Hapus Akun",
            onConfirm: async (okButton) => {
                clearMessage(usersMessage);
                setBusy(okButton, true, "Menghapus...");
                try {
                    const { error } = await db.rpc("admin_delete_user", { target_user_id: user.id });
                    if (error) {
                        throw error;
                    }
                    confirmDialog.close();
                    await loadUsers();
                    showMessage(usersMessage, "Akun \"" + displayName + "\" berhasil dihapus.", "success");
                } catch (error) {
                    console.error("Gagal menghapus pengguna:", error);
                    confirmDialog.close();
                    showMessage(usersMessage, "Akun gagal dihapus. " + errorText(error), "error");
                } finally {
                    setBusy(okButton, false);
                }
            }
        });
    }

    function renderUsers() {
        const keyword = userSearch.value.trim().toLowerCase();
        const filtered = usersList.filter((user) => {
            if (!keyword) {
                return true;
            }
            return [user.full_name, user.email, user.role].join(" ").toLowerCase().includes(keyword);
        });

        usersTableBody.replaceChildren();
        if (filtered.length === 0) {
            setTableMessage(
                usersTableBody,
                4,
                usersList.length === 0 ? "Belum ada akun pengguna." : "Tidak ada pengguna yang sesuai pencarian."
            );
            return;
        }
        filtered.forEach((user) => usersTableBody.appendChild(buildUserRow(user)));
    }

    async function updateUserRole(id, role, button) {
        if (!ROLE_LABELS[role]) {
            showMessage(usersMessage, "Peran akun tidak valid.", "error");
            return;
        }
        clearMessage(usersMessage);
        setBusy(button, true, "Menyimpan...");
        try {
            const { error } = await db.rpc("admin_update_user_role", { p_user_id: id, p_role: role });
            if (error) {
                throw error;
            }
            await loadUsers();
            showMessage(usersMessage, "Peran pengguna berhasil diperbarui menjadi " + ROLE_LABELS[role] + ".", "success");
        } catch (error) {
            console.error("Gagal memperbarui peran pengguna:", error);
            showMessage(usersMessage, "Peran pengguna gagal diperbarui. " + errorText(error), "error");
        } finally {
            setBusy(button, false);
        }
    }

    // =====================================================================
    // 10. DIALOG DETAIL LAPORAN
    // =====================================================================
    function addDetailItem(grid, label, value, fullWidth) {
        const item = el("div", "detail-item" + (fullWidth ? " detail-item-full" : ""));
        item.appendChild(el("dt", "", label));
        item.appendChild(el("dd", "", value || "-"));
        grid.appendChild(item);
    }

    function buildTimeline(status) {
        const order = { Menunggu: 0, Diproses: 1, Selesai: 2 };
        const currentIndex = Object.prototype.hasOwnProperty.call(order, status) ? order[status] : 0;
        const steps = [
            ["Menunggu", "Laporan diterima dan menunggu tinjauan petugas."],
            ["Diproses", "Petugas sedang meninjau dan menindaklanjuti laporan."],
            ["Selesai", "Gangguan telah ditangani dan fasilitas kembali berfungsi."]
        ];
        const timeline = el("ol", "timeline");
        steps.forEach(([label, description], index) => {
            const stateClass = index < currentIndex ? " is-done" : (index === currentIndex ? " is-current" : "");
            const item = el("li", "timeline-step" + stateClass);
            item.appendChild(el("span", "timeline-dot", String(index + 1)));
            const body = el("div", "timeline-body");
            body.appendChild(el("strong", "", label));
            body.appendChild(el("span", "", description));
            item.appendChild(body);
            timeline.appendChild(item);
        });
        return timeline;
    }

    async function copyText(text) {
        if (navigator.clipboard && window.isSecureContext) {
            await navigator.clipboard.writeText(text);
            return true;
        }
        const helper = document.createElement("textarea");
        helper.value = text;
        helper.setAttribute("readonly", "");
        helper.style.position = "fixed";
        helper.style.opacity = "0";
        document.body.appendChild(helper);
        helper.select();
        let success = false;
        try {
            success = document.execCommand("copy");
        } finally {
            helper.remove();
        }
        if (!success) {
            throw new Error("Penyalinan otomatis tidak didukung browser.");
        }
        return true;
    }

    function flashButtonLabel(button, label, fallback) {
        button.textContent = label;
        window.setTimeout(() => {
            button.textContent = fallback;
        }, 1800);
    }

    function openReportDetail(report, reporter) {
        if (!report) {
            return;
        }
        detailTitle.textContent = report.kategori;
        detailBody.replaceChildren();

        // Ringkasan status & kode pelacakan
        const summary = el("div", "detail-summary");
        summary.appendChild(statusBadge(report.status));
        summary.appendChild(el("code", "detail-code", report.id));
        const copyButton = el("button", "btn btn-ghost btn-small detail-copy-btn", "Salin kode");
        copyButton.type = "button";
        copyButton.addEventListener("click", async () => {
            try {
                await copyText(report.id);
                flashButtonLabel(copyButton, "Tersalin!", "Salin kode");
            } catch (error) {
                console.error("Gagal menyalin kode:", error);
                flashButtonLabel(copyButton, "Gagal menyalin", "Salin kode");
            }
        });
        summary.appendChild(copyButton);
        detailBody.appendChild(summary);

        // Foto bukti
        if (isHttpUrl(report.foto)) {
            const figure = el("figure", "detail-photo");
            const image = document.createElement("img");
            image.src = report.foto;
            image.alt = "Foto bukti kerusakan: " + report.kategori;
            image.loading = "lazy";
            image.referrerPolicy = "no-referrer";
            image.addEventListener("error", () => {
                image.replaceWith(el("p", "inline-message", "Foto bukti tidak dapat dimuat."));
            });
            figure.appendChild(image);
            const caption = el("figcaption");
            caption.appendChild(document.createTextNode("Foto bukti kerusakan · "));
            const link = el("a", "", "Buka ukuran penuh");
            link.href = report.foto;
            link.target = "_blank";
            link.rel = "noopener noreferrer";
            caption.appendChild(link);
            figure.appendChild(caption);
            detailBody.appendChild(figure);
        }

        // Informasi laporan
        const grid = el("dl", "detail-grid");
        addDetailItem(grid, "Kategori gangguan", report.kategori);
        addDetailItem(grid, "Lokasi", locationText(report));
        if (reporter) {
            const reporterName = reporter.full_name || reporter.email || "Pengguna Kampus";
            const reporterText = reporter.email && reporter.full_name
                ? reporterName + " (" + reporter.email + ")"
                : reporterName;
            addDetailItem(grid, "Pelapor", reporterText);
        }
        addDetailItem(grid, "Waktu laporan", formatDateTime(report.created_at));
        addDetailItem(grid, "Pembaruan terakhir", formatDateTime(report.updated_at));
        addDetailItem(grid, "Uraian gangguan", report.keterangan || "-", true);
        detailBody.appendChild(grid);

        // Timeline status
        detailBody.appendChild(el("h3", "detail-section-title", "Riwayat status penanganan"));
        detailBody.appendChild(buildTimeline(report.status));

        if (!detailDialog.open) {
            detailDialog.showModal();
        }
    }

    // =====================================================================
    // 11. HALAMAN & DIALOG TENTANG
    // =====================================================================
    function fillAboutContent() {
        if (!aboutTemplate) {
            return;
        }
        [aboutPageContent, aboutDialogBody].forEach((container) => {
            if (container && !container.hasChildNodes()) {
                container.appendChild(aboutTemplate.content.cloneNode(true));
            }
        });
    }

    function openAboutDialog() {
        if (!aboutDialog.open) {
            aboutDialog.showModal();
        }
    }

    function bindAboutEvents() {
        fillAboutContent();
        openAboutButton.addEventListener("click", openAboutDialog);
        aboutClose.addEventListener("click", () => aboutDialog.close());
        aboutDialog.addEventListener("click", (event) => {
            if (event.target === aboutDialog) {
                aboutDialog.close();
            }
        });
    }

    // =====================================================================
    // 12. EVENT BINDING DAN INISIALISASI
    // =====================================================================
    function openPhotoPicker() {
        fotoInput.value = "";
        fotoInput.click();
    }

    function bindAuthEvents() {
        document.querySelectorAll("[data-auth-mode]").forEach((button) => {
            button.addEventListener("click", () => showAuthMode(button.dataset.authMode));
        });
        document.querySelectorAll("[data-password-toggle]").forEach((toggle) => {
            toggle.addEventListener("click", () => togglePasswordVisibility(toggle));
        });
        loginForm.addEventListener("submit", handleLoginSubmit);
        registerForm.addEventListener("submit", handleRegisterSubmit);
        if (forgotForm) {
            forgotForm.addEventListener("submit", handleForgotSubmit);
        }
        if (resetPasswordForm) {
            resetPasswordForm.addEventListener("submit", handleResetPasswordSubmit);
        }
        if (cancelResetButton) {
            cancelResetButton.addEventListener("click", async () => {
                isPasswordRecovery = false;
                await db.auth.signOut().catch(() => {});
                showSignedOut();
            });
        }
        logoutButton.addEventListener("click", handleLogout);
    }

    function bindNavigationEvents() {
        // Delegasi semua tombol navigasi (nav, tombol cepat, empty state, brand).
        document.addEventListener("click", (event) => {
            const trigger = event.target.closest("[data-nav]");
            if (!trigger) {
                return;
            }
            event.preventDefault();
            if (!currentProfile) {
                return;
            }
            const target = trigger.dataset.nav;
            navigateTo(target === "home" ? defaultPageForRole(currentProfile.role) : target);
        });

        window.addEventListener("hashchange", () => {
            // Tautan "Lewati ke konten utama" memakai #main-content; bukan rute halaman.
            if (window.location.hash === "#main-content") {
                return;
            }
            if (!currentProfile) {
                if (window.location.hash) {
                    history.replaceState(null, "", window.location.pathname + window.location.search);
                }
                return;
            }
            const requested = window.location.hash.replace(/^#\/?/, "");
            const page = isPageAllowed(requested, currentProfile.role) ? requested : defaultPageForRole(currentProfile.role);
            navigateTo(page, { replace: true });
        });
    }

    function bindReportEvents() {
        lantaiSelect.addEventListener("change", () => updateRoomOptions());
        reportForm.addEventListener("reset", () => {
            window.setTimeout(() => {
                resetRoomSelect();
                clearPhotoSelection();
            }, 0);
        });
        reportForm.addEventListener("submit", handleReportSubmit);

        uploadZone.addEventListener("click", openPhotoPicker);
        uploadZone.addEventListener("keydown", (event) => {
            if (event.key === "Enter" || event.key === " ") {
                event.preventDefault();
                openPhotoPicker();
            }
        });
        fotoInput.addEventListener("change", () => {
            const file = fotoInput.files && fotoInput.files[0];
            if (file) {
                handlePhotoFile(file);
            }
        });
        ["dragenter", "dragover"].forEach((eventName) => {
            uploadZone.addEventListener(eventName, (event) => {
                event.preventDefault();
                uploadZone.classList.add("is-dragover");
            });
        });
        ["dragleave", "drop"].forEach((eventName) => {
            uploadZone.addEventListener(eventName, (event) => {
                event.preventDefault();
                uploadZone.classList.remove("is-dragover");
            });
        });
        uploadZone.addEventListener("drop", (event) => {
            const files = event.dataTransfer && event.dataTransfer.files;
            const file = files && files[0];
            if (file) {
                handlePhotoFile(file);
            }
        });
        changePhotoButton.addEventListener("click", openPhotoPicker);
        removePhotoButton.addEventListener("click", () => {
            clearPhotoSelection();
            clearMessage(formMessage);
        });

        copyReceiptCode.addEventListener("click", async () => {
            const code = receiptCode.textContent.trim();
            if (!code) {
                return;
            }
            try {
                await copyText(code);
                showMessage(formMessage, "Kode pelacakan berhasil disalin.", "success");
            } catch (error) {
                console.error("Gagal menyalin kode:", error);
                showMessage(formMessage, "Penyalinan otomatis gagal. Salin kode secara manual: " + code, "error");
            }
        });
        viewReceiptDetail.addEventListener("click", () => {
            if (lastSubmittedReport) {
                openReportDetail(lastSubmittedReport);
            }
        });
    }

    function bindHistoryEvents() {
        trackingForm.addEventListener("submit", (event) => {
            event.preventDefault();
            lookupTracking(trackingCodeInput.value);
        });
        historyFilter.addEventListener("change", renderStudentReports);
        refreshHistoryButton.addEventListener("click", loadStudentReports);
    }

    function bindStaffEvents() {
        staffSearch.addEventListener("input", renderStaffReports);
        staffStatusFilter.addEventListener("change", renderStaffReports);
        staffCategoryFilter.addEventListener("change", renderStaffReports);
        refreshReportsButton.addEventListener("click", () => {
            Promise.all([loadStaffReports(), loadStaffSummary()]);
        });
        if (clearDoneReportsButton) {
            clearDoneReportsButton.addEventListener("click", promptClearDoneReports);
        }
        if (confirmDialog) {
            confirmClose.addEventListener("click", () => confirmDialog.close());
            confirmCancelButton.addEventListener("click", () => confirmDialog.close());
            confirmDialog.addEventListener("click", (event) => {
                if (event.target === confirmDialog) {
                    confirmDialog.close();
                }
            });
            confirmDialog.addEventListener("close", () => {
                pendingConfirmAction = null;
            });
            confirmOkButton.addEventListener("click", () => {
                if (typeof pendingConfirmAction === "function") {
                    pendingConfirmAction(confirmOkButton);
                }
            });
        }
        userSearch.addEventListener("input", renderUsers);
        refreshUsersButton.addEventListener("click", loadUsers);
    }

    function bindDetailDialogEvents() {
        detailClose.addEventListener("click", () => detailDialog.close());
        detailDialog.addEventListener("click", (event) => {
            if (event.target === detailDialog) {
                detailDialog.close();
            }
        });
        detailDialog.addEventListener("close", () => {
            detailBody.replaceChildren();
        });
    }

    function bindAppEvents() {
        bindNavigationEvents();
        bindReportEvents();
        bindHistoryEvents();
        bindStaffEvents();
        bindDetailDialogEvents();
        bindNotificationEvents();
    }

    // =====================================================================
    // 13. PWA INSTALL & NOTIFIKASI REAL-TIME
    // =====================================================================
    function notifStorageKey() {
        return currentProfile ? "pengaduan_notif_" + currentProfile.id : "";
    }

    function loadNotifications() {
        const key = notifStorageKey();
        if (!key) {
            notifications = [];
            renderNotifications();
            return;
        }
        try {
            const raw = localStorage.getItem(key);
            const parsed = raw ? JSON.parse(raw) : [];
            notifications = Array.isArray(parsed)
                ? parsed.filter((item) => item && typeof item === "object").slice(0, 25)
                : [];
        } catch (error) {
            notifications = [];
        }
        renderNotifications();
    }

    function saveNotifications() {
        const key = notifStorageKey();
        if (!key) {
            return;
        }
        try {
            localStorage.setItem(key, JSON.stringify(notifications.slice(0, 25)));
        } catch (error) {
            // Abaikan jika localStorage penuh
        }
    }

    function renderNotifications() {
        if (!notifList || !notifBadge) {
            return;
        }
        const unreadCount = notifications.filter((item) => !item.read).length;
        notifBadge.textContent = unreadCount > 99 ? "99+" : String(unreadCount);
        notifBadge.hidden = unreadCount === 0;
        if (markAllReadButton) {
            markAllReadButton.disabled = unreadCount === 0;
        }

        notifList.replaceChildren();
        if (notifications.length === 0) {
            notifList.appendChild(el("p", "notif-empty", "Belum ada notifikasi."));
            return;
        }
        notifications.forEach((item) => {
            const button = document.createElement("button");
            button.type = "button";
            button.className = "notif-item" + (item.read ? "" : " is-unread");
            button.appendChild(el("strong", "", item.title));
            button.appendChild(el("span", "", item.body));
            button.appendChild(el("small", "", formatDateTime(item.createdAt)));
            button.addEventListener("click", () => {
                item.read = true;
                saveNotifications();
                renderNotifications();
                if (notifDropdown) {
                    notifDropdown.hidden = true;
                    notifBellButton.setAttribute("aria-expanded", "false");
                }
                if (item.page && currentProfile && isPageAllowed(item.page, currentProfile.role)) {
                    navigateTo(item.page);
                }
            });
            notifList.appendChild(button);
        });
    }

    function markAllNotificationsRead() {
        if (notifications.length === 0) {
            return;
        }
        notifications.forEach((item) => {
            item.read = true;
        });
        saveNotifications();
        renderNotifications();
    }

    function showToast(title, body) {
        if (!toastContainer) {
            return;
        }
        const toast = el("div", "toast-item");
        const content = el("div", "toast-body");
        content.appendChild(el("strong", "", title));
        content.appendChild(el("span", "", body));
        const closeButton = el("button", "toast-close", "\u00d7");
        closeButton.type = "button";
        closeButton.setAttribute("aria-label", "Tutup notifikasi");
        closeButton.addEventListener("click", () => toast.remove());
        toast.appendChild(content);
        toast.appendChild(closeButton);
        toastContainer.appendChild(toast);

        window.setTimeout(() => {
            if (toast.parentNode) {
                toast.remove();
            }
        }, 6500);
    }

    function sendBrowserNotification(title, body) {
        if (!("Notification" in window) || Notification.permission !== "granted") {
            return;
        }
        try {
            new Notification(title, {
                body,
                icon: "./icons/icon-192.png",
                tag: "pengaduan-unida-" + Date.now()
            });
        } catch (error) {
            // Abaikan pada browser yang membatasi constructor Notification langsung
        }
    }

    function updateBrowserNotifButton() {
        if (!enableBrowserNotifButton) {
            return;
        }
        const canAsk = "Notification" in window && Notification.permission === "default";
        enableBrowserNotifButton.hidden = !canAsk;
    }

    function addNotification(entry) {
        const item = {
            id: randomId(),
            title: entry.title,
            body: entry.body,
            page: entry.page || "",
            createdAt: new Date().toISOString(),
            read: false
        };
        notifications.unshift(item);
        if (notifications.length > 25) {
            notifications = notifications.slice(0, 25);
        }
        saveNotifications();
        renderNotifications();
        showToast(item.title, item.body);
        sendBrowserNotification(item.title, item.body);
    }

    function unsubscribeRealtime() {
        if (db && realtimeChannel) {
            db.removeChannel(realtimeChannel);
        }
        realtimeChannel = null;
    }

    function subscribeRealtime(profile) {
        unsubscribeRealtime();
        if (!db || typeof db.channel !== "function" || !profile) {
            return;
        }
        const isStaff = profile.role === "admin";
        const channelName = "pengaduan-realtime-" + profile.id;

        if (isStaff) {
            realtimeChannel = db
                .channel(channelName)
                .on(
                    "postgres_changes",
                    { event: "INSERT", schema: "public", table: "pengaduan" },
                    (payload) => {
                        const row = payload && payload.new ? payload.new : null;
                        if (!row || !currentProfile) {
                            return;
                        }
                        const loc = locationText(row);
                        addNotification({
                            title: "Laporan Baru Masuk",
                            body: row.kategori + " · " + loc,
                            page: "kelola"
                        });
                        if (currentPage === "kelola") {
                            Promise.all([loadStaffReports(), loadStaffSummary()]);
                        }
                    }
                )
                .subscribe();
            return;
        }

        realtimeChannel = db
            .channel(channelName)
            .on(
                "postgres_changes",
                {
                    event: "UPDATE",
                    schema: "public",
                    table: "pengaduan",
                    filter: "user_id=eq." + profile.id
                },
                (payload) => {
                    const row = payload && payload.new ? payload.new : null;
                    if (!row || !currentProfile) {
                        return;
                    }
                    const loc = locationText(row);
                    addNotification({
                        title: "Status Laporan Diperbarui: " + row.status,
                        body: row.kategori + " (" + loc + ")",
                        page: "riwayat"
                    });
                    if (currentPage === "riwayat") {
                        loadStudentReports();
                    } else if (currentPage === "beranda") {
                        loadStudentSummary();
                    }
                }
            )
            .subscribe();
    }

    // Pada layar kecil, topbar bisa terdiri dari beberapa baris (brand, aksi akun, navigasi).
    // Dropdown notifikasi diposisikan di bawah topbar agar tidak menutupi tombol akun/navigasi.
    function positionNotifDropdown() {
        if (!notifDropdown || notifDropdown.hidden) {
            return;
        }
        if (window.matchMedia("(max-width: 640px)").matches) {
            const topbar = document.querySelector(".topbar");
            const top = Math.round((topbar ? topbar.getBoundingClientRect().bottom : 66) + 8);
            notifDropdown.style.top = top + "px";
            notifDropdown.style.maxHeight = Math.max(200, window.innerHeight - top - 12) + "px";
        } else {
            notifDropdown.style.top = "";
            notifDropdown.style.maxHeight = "";
        }
    }

    function closeNotifDropdown() {
        if (!notifDropdown || notifDropdown.hidden) {
            return;
        }
        notifDropdown.hidden = true;
        notifBellButton.setAttribute("aria-expanded", "false");
    }

    function bindNotificationEvents() {
        if (!notifBellButton || !notifDropdown) {
            return;
        }
        notifBellButton.addEventListener("click", (event) => {
            event.stopPropagation();
            const isOpen = !notifDropdown.hidden;
            notifDropdown.hidden = isOpen;
            notifBellButton.setAttribute("aria-expanded", String(!isOpen));
            if (!isOpen) {
                positionNotifDropdown();
            }
            updateBrowserNotifButton();
        });
        document.addEventListener("click", (event) => {
            if (!notifDropdown.hidden && notifWrap && !notifWrap.contains(event.target)) {
                closeNotifDropdown();
            }
        });
        document.addEventListener("keydown", (event) => {
            if (event.key === "Escape" && !notifDropdown.hidden) {
                closeNotifDropdown();
                notifBellButton.focus();
            }
        });
        window.addEventListener("resize", positionNotifDropdown);
        if (markAllReadButton) {
            markAllReadButton.addEventListener("click", markAllNotificationsRead);
        }
        if (enableBrowserNotifButton) {
            enableBrowserNotifButton.addEventListener("click", async () => {
                if (!("Notification" in window)) {
                    return;
                }
                try {
                    await Notification.requestPermission();
                } catch (error) {
                    // Abaikan jika diblokir
                }
                updateBrowserNotifButton();
            });
        }
    }

    function bindPwaEvents() {
        window.addEventListener("beforeinstallprompt", (event) => {
            event.preventDefault();
            deferredInstallPrompt = event;
            if (installAppButton) {
                installAppButton.hidden = false;
            }
        });
        window.addEventListener("appinstalled", () => {
            deferredInstallPrompt = null;
            if (installAppButton) {
                installAppButton.hidden = true;
            }
        });
        if (installAppButton) {
            installAppButton.addEventListener("click", async () => {
                if (!deferredInstallPrompt) {
                    return;
                }
                deferredInstallPrompt.prompt();
                try {
                    await deferredInstallPrompt.userChoice;
                } catch (error) {
                    // Abaikan
                }
                deferredInstallPrompt = null;
                installAppButton.hidden = true;
            });
        }
    }

    async function init() {
        // Konten Tentang dan event PWA dipasang lebih dulu agar tetap bekerja
        // meskipun CDN Supabase gagal dimuat.
        bindAboutEvents();
        bindPwaEvents();

        // Simpan error redirect (mis. tautan reset kedaluwarsa) sebelum klien
        // Supabase membersihkan URL.
        const redirectError = authRedirectError();

        if (!window.supabase || typeof window.supabase.createClient !== "function") {
            disableAuthForms(true);
            showAuthMode("login");
            showMessage(authMessage, "Library Supabase gagal dimuat dari CDN. Periksa koneksi internet lalu muat ulang halaman.", "error");
            return;
        }
        if (!SUPABASE_URL || !SUPABASE_KEY) {
            disableAuthForms(true);
            showAuthMode("login");
            showMessage(authMessage, "Konfigurasi Supabase belum diisi. Lengkapi SUPABASE_URL dan SUPABASE_PUBLISHABLE_KEY di file config.js.", "error");
            return;
        }

        try {
            db = window.supabase.createClient(SUPABASE_URL, SUPABASE_KEY, {
                auth: { persistSession: true, autoRefreshToken: true, detectSessionInUrl: true }
            });
        } catch (error) {
            console.error("Gagal membuat klien Supabase:", error);
            disableAuthForms(true);
            showAuthMode("login");
            showMessage(authMessage, "Aplikasi gagal terhubung ke Supabase. " + errorText(error), "error");
            return;
        }

        bindAuthEvents();
        bindAppEvents();
        resetRoomSelect();

        const recoveryHash = !redirectError && window.location.hash.includes("type=recovery");
        if (recoveryHash) {
            isPasswordRecovery = true;
        }

        db.auth.onAuthStateChange((event) => {
            if (event === "PASSWORD_RECOVERY") {
                isPasswordRecovery = true;
                appShell.hidden = true;
                authPanel.hidden = false;
                showAuthMode("reset");
                showMessage(authMessage, "Tautan verifikasi valid. Silakan buat kata sandi baru Anda.", "info");
                return;
            }
            if (event === "SIGNED_OUT" && currentProfile && !manualSignOut) {
                showSignedOut("Sesi Anda telah berakhir. Silakan masuk kembali.", "info");
            }
        });

        try {
            const { data, error } = await db.auth.getSession();
            if (error) {
                throw error;
            }
            if (redirectError) {
                await db.auth.signOut().catch(() => {});
                history.replaceState(null, "", window.location.pathname);
                isPasswordRecovery = false;
                showSignedOut(authErrorText(redirectError), "error");
            } else if (isPasswordRecovery && data.session) {
                appShell.hidden = true;
                authPanel.hidden = false;
                showAuthMode("reset");
                showMessage(authMessage, "Tautan verifikasi valid. Silakan buat kata sandi baru Anda.", "info");
            } else if (data.session) {
                await applySession(data.session);
            } else {
                showSignedOut();
            }
        } catch (error) {
            console.error("Gagal memeriksa sesi:", error);
            showSignedOut("Sesi belum dapat diperiksa. " + errorText(error), "error");
        }
    }

    init();
})();
