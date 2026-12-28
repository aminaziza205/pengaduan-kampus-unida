/**
 * Script build Vercel untuk menghasilkan config.js dari Environment Variables
 * sehingga SUPABASE_URL dan SUPABASE_PUBLISHABLE_KEY tidak perlu disimpan di GitHub.
 */
const fs = require("fs");

const supabaseUrl = process.env.SUPABASE_URL || "";
const supabaseKey = process.env.SUPABASE_PUBLISHABLE_KEY || "";

if (!supabaseUrl || !supabaseKey) {
    console.warn("Peringatan: SUPABASE_URL atau SUPABASE_PUBLISHABLE_KEY belum diisi di Environment Variables Vercel.");
}

const configContent = `window.APP_CONFIG = {
    SUPABASE_URL: ${JSON.stringify(supabaseUrl)},
    SUPABASE_PUBLISHABLE_KEY: ${JSON.stringify(supabaseKey)},
    STORAGE_BUCKET: "bukti-pengaduan",
    MAX_PHOTO_SIZE: 2 * 1024 * 1024,
    ALLOWED_PHOTO_TYPES: ["image/jpeg", "image/png", "image/webp"]
};
`;

fs.writeFileSync("config.js", configContent, "utf8");
console.log("config.js berhasil dibuat untuk produksi.");
