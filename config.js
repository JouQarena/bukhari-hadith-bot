/**
 * ═══════════════════════════════════════════════════════════════
 *  ملف الإعدادات والثوابت - بوت أحاديث صحيح البخاري
 *  v3.0 - مع slash commands و DST support
 * ═══════════════════════════════════════════════════════════════
 */

require('dotenv').config();
const path = require('path');

// ═══════════════════════════════════════════════════════════
//  Discord
// ═══════════════════════════════════════════════════════════

const DISCORD_TOKEN = process.env.DISCORD_BOT_TOKEN;
const CLIENT_ID = process.env.CLIENT_ID;  // مطلوب لـ slash commands

if (!DISCORD_TOKEN) {
    console.error('❌ لم يتم العثور على DISCORD_BOT_TOKEN في ملف .env');
    process.exit(1);
}
if (!CLIENT_ID) {
    console.error('❌ لم يتم العثور على CLIENT_ID في ملف .env (مطلوب لـ Slash Commands)');
    process.exit(1);
}

// ═══════════════════════════════════════════════════════════
//  Database & Data
// ═══════════════════════════════════════════════════════════

const DB_PATH = path.join(__dirname, 'hadiths.db');
const HADITH_FILE_PATH = path.join(__dirname, 'data', 'bukhari.json');
const HADITH_BOOK_NAME_AR = 'صحيح البخاري';
const HADITH_BOOK_NAME_EN = 'Sahih al-Bukhari';

// ═══════════════════════════════════════════════════════════
//  Schedule (مع دعم DST التلقائي)
// ═══════════════════════════════════════════════════════════

// التوقيت الافتراضي: 1:00 ظهراً بتوقيت القاهرة
// DST في مصر: آخر خميس أبريل (صيفي) -> آخر خميس أكتوبر (شتوي)
const DEFAULT_TIMEZONE = process.env.TIMEZONE || 'Africa/Cairo';
const DEFAULT_HOUR = parseInt(process.env.DAILY_HOUR || '13');  // 1 PM
const DEFAULT_MINUTE = parseInt(process.env.DAILY_MINUTE || '0');

// ═══════════════════════════════════════════════════════════
//  Colors
// ═══════════════════════════════════════════════════════════

const COLORS = {
    PRIMARY: 0x0d6f6f,
    GOLD: 0xc9a227,
    SUCCESS: 0x2ecc71,
    ERROR: 0xe74c3c,
    WARNING: 0xf39c12,
    INFO: 0x3498db,
    DAILY: 0x1e3a5f,
    MUTN: 0x1b5e20,
    SANAD: 0x4a148c
};

// ═══════════════════════════════════════════════════════════
//  Discord Embed Limits
// ═══════════════════════════════════════════════════════════

const EMBED_LIMITS = {
    TITLE: 256,
    DESCRIPTION: 4096,
    FIELD_NAME: 256,
    FIELD_VALUE: 1024,
    FOOTER: 2048,
    AUTHOR: 256,
    TOTAL: 6000
};

// ═══════════════════════════════════════════════════════════
//  Cooldowns
// ═══════════════════════════════════════════════════════════

const COOLDOWNS = {
    HADITH: 30 * 1000,
    STATS: 10 * 1000
};

module.exports = {
    DISCORD_TOKEN,
    CLIENT_ID,
    DB_PATH,
    HADITH_FILE_PATH,
    HADITH_BOOK_NAME_AR,
    HADITH_BOOK_NAME_EN,
    DEFAULT_TIMEZONE,
    DEFAULT_HOUR,
    DEFAULT_MINUTE,
    COLORS,
    EMBED_LIMITS,
    COOLDOWNS
};
