/**
 * ═══════════════════════════════════════════════════════════════
 *  طبقة قاعدة البيانات - مع إعدادات قابلة للتعديل
 * ═══════════════════════════════════════════════════════════════
 */

const sqlite3 = require('sqlite3').verbose();
const fs = require('fs');
const { DB_PATH, HADITH_FILE_PATH, DEFAULT_TIMEZONE, DEFAULT_HOUR, DEFAULT_MINUTE } = require('./config');

const db = new sqlite3.Database(DB_PATH);

// ── In-memory caches ──
let hadithsCache = null;
let sentHadithsSet = new Set();
let isInitialized = false;

// ═══════════════════════════════════════════════════════════
//  تهيئة قاعدة البيانات
// ═══════════════════════════════════════════════════════════

function initDatabase() {
    return new Promise((resolve, reject) => {
        db.serialize(() => {
            db.run(`
                CREATE TABLE IF NOT EXISTS sent_hadiths (
                    id INTEGER PRIMARY KEY,
                    sent_date DATETIME DEFAULT CURRENT_TIMESTAMP
                )
            `);

            db.run(`
                CREATE TABLE IF NOT EXISTS bot_state (
                    key TEXT PRIMARY KEY,
                    value TEXT
                )
            `);

            db.run(`
                CREATE TABLE IF NOT EXISTS server_channels (
                    guild_id TEXT PRIMARY KEY,
                    channel_id TEXT,
                    channel_name TEXT,
                    created_at DATETIME DEFAULT CURRENT_TIMESTAMP
                )
            `);

            // جدول السيرفرات مع إعدادات التوقيت لكل سيرفر
            db.run(`
                CREATE TABLE IF NOT EXISTS server_channels (
                    guild_id TEXT PRIMARY KEY,
                    channel_id TEXT,
                    channel_name TEXT,
                    daily_hour INTEGER DEFAULT 13,
                    daily_minute INTEGER DEFAULT 0,
                    timezone TEXT DEFAULT 'Africa/Cairo',
                    created_at DATETIME DEFAULT CURRENT_TIMESTAMP,
                    updated_at DATETIME DEFAULT CURRENT_TIMESTAMP
                )
            `);

            // Migration: إضافة الأعمدة الجديدة إذا كانت غير موجودة
            const columnsToAdd = [
                { name: 'daily_hour', def: 'INTEGER DEFAULT 13' },
                { name: 'daily_minute', def: 'INTEGER DEFAULT 0' },
                { name: 'timezone', def: "TEXT DEFAULT 'Africa/Cairo'" },
                { name: 'updated_at', def: 'DATETIME DEFAULT CURRENT_TIMESTAMP' }
            ];

            let pendingMigrations = columnsToAdd.length;
            let migrationErrors = [];

            for (const col of columnsToAdd) {
                db.run(
                    `ALTER TABLE server_channels ADD COLUMN ${col.name} ${col.def}`,
                    (err) => {
                        // الخطأ "duplicate column" مقبول
                        if (err && !err.message.includes('duplicate column')) {
                            migrationErrors.push(err.message);
                        }
                        pendingMigrations--;
                        if (pendingMigrations === 0) {
                            // بعد الـ migration، أنشئ باقي الجداول
                            db.run(`
                                CREATE TABLE IF NOT EXISTS bot_settings (
                                    key TEXT PRIMARY KEY,
                                    value TEXT,
                                    updated_at DATETIME DEFAULT CURRENT_TIMESTAMP
                                )
                            `, (err) => {
                                if (err) reject(err);
                                else resolve();
                            });
                        }
                    }
                );
            }
        });
    });
}

// ═══════════════════════════════════════════════════════════
//  تحميل الأحاديث
// ═══════════════════════════════════════════════════════════

function loadHadiths() {
    if (hadithsCache) return hadithsCache;

    try {
        const rawData = fs.readFileSync(HADITH_FILE_PATH, 'utf8');
        const data = JSON.parse(rawData);

        let hadiths = [];

        if (Array.isArray(data)) {
            hadiths = data;
        } else if (Array.isArray(data.hadiths)) {
            hadiths = data.hadiths;
        } else if (data.books && Array.isArray(data.books)) {
            for (const book of data.books) {
                if (Array.isArray(book.chapters)) {
                    for (const chapter of book.chapters) {
                        if (Array.isArray(chapter.hadiths)) {
                            hadiths = hadiths.concat(chapter.hadiths);
                        }
                    }
                }
            }
        } else if (Array.isArray(data.chapters)) {
            for (const chapter of data.chapters) {
                if (Array.isArray(chapter.hadiths)) {
                    hadiths = hadiths.concat(chapter.hadiths);
                }
            }
        }

        hadithsCache = hadiths.filter(h => h && h.id != null);
        return hadithsCache;
    } catch (error) {
        console.error('❌ خطأ في قراءة ملف الأحاديث:', error.message);
        return [];
    }
}

// ═══════════════════════════════════════════════════════════
//  Server Channels (مع إعدادات التوقيت لكل سيرفر)
// ═══════════════════════════════════════════════════════════

function saveServerChannel(guildId, channelId, channelName, schedule = null) {
    return new Promise((resolve, reject) => {
        const hour = schedule?.hour ?? 13;
        const minute = schedule?.minute ?? 0;
        const timezone = schedule?.timezone ?? 'Africa/Cairo';

        db.run(
            `INSERT OR REPLACE INTO server_channels
             (guild_id, channel_id, channel_name, daily_hour, daily_minute, timezone, updated_at)
             VALUES (?, ?, ?, ?, ?, ?, CURRENT_TIMESTAMP)`,
            [guildId, channelId, channelName, hour, minute, timezone],
            (err) => err ? reject(err) : resolve()
        );
    });
}

function getServerChannel(guildId) {
    return new Promise((resolve, reject) => {
        db.get(
            `SELECT channel_id, channel_name, daily_hour, daily_minute, timezone
             FROM server_channels WHERE guild_id = ?`,
            [guildId],
            (err, row) => err ? reject(err) : resolve(row)
        );
    });
}

function deleteServerChannel(guildId) {
    return new Promise((resolve, reject) => {
        db.run(
            `DELETE FROM server_channels WHERE guild_id = ?`,
            [guildId],
            (err) => err ? reject(err) : resolve()
        );
    });
}

function getAllServerChannels() {
    return new Promise((resolve, reject) => {
        db.all(
            `SELECT guild_id, channel_id, channel_name, daily_hour, daily_minute, timezone
             FROM server_channels`,
            (err, rows) => err ? reject(err) : resolve(rows || [])
        );
    });
}

/**
 * تحديث إعدادات سيرفر واحد فقط (الوقت/المنطقة)
 */
function updateServerSchedule(guildId, schedule) {
    return new Promise((resolve, reject) => {
        const updates = [];
        const values = [];

        if (schedule.hour !== undefined && schedule.hour !== null) {
            updates.push('daily_hour = ?');
            values.push(schedule.hour);
        }
        if (schedule.minute !== undefined && schedule.minute !== null) {
            updates.push('daily_minute = ?');
            values.push(schedule.minute);
        }
        if (schedule.timezone !== undefined && schedule.timezone !== null) {
            updates.push('timezone = ?');
            values.push(schedule.timezone);
        }

        if (updates.length === 0) return resolve();

        updates.push('updated_at = CURRENT_TIMESTAMP');
        values.push(guildId);

        db.run(
            `UPDATE server_channels SET ${updates.join(', ')} WHERE guild_id = ?`,
            values,
            (err) => err ? reject(err) : resolve()
        );
    });
}

// ═══════════════════════════════════════════════════════════
//  Sent Hadiths Tracking
// ═══════════════════════════════════════════════════════════

function loadSentHadithsSet() {
    return new Promise((resolve, reject) => {
        db.all(
            `SELECT id FROM sent_hadiths`,
            (err, rows) => {
                if (err) return reject(err);
                sentHadithsSet = new Set((rows || []).map(r => r.id));
                resolve();
            }
        );
    });
}

function markHadithAsSent(hadithId) {
    return new Promise((resolve, reject) => {
        db.run(
            `INSERT OR IGNORE INTO sent_hadiths (id) VALUES (?)`,
            [hadithId],
            (err) => {
                if (err) return reject(err);
                sentHadithsSet.add(hadithId);
                resolve();
            }
        );
    });
}

function isHadithSent(hadithId) {
    return sentHadithsSet.has(hadithId);
}

function getSentHadithsCount() {
    return sentHadithsSet.size;
}

function resetCycle() {
    return new Promise((resolve, reject) => {
        db.run(`DELETE FROM sent_hadiths`, (err) => {
            if (err) return reject(err);
            sentHadithsSet.clear();
            resolve();
        });
    });
}

// ═══════════════════════════════════════════════════════════
//  Bot State
// ═══════════════════════════════════════════════════════════

function saveTotalHadithsCount(count) {
    return new Promise((resolve, reject) => {
        db.run(
            `INSERT OR REPLACE INTO bot_state (key, value) VALUES (?, ?)`,
            ['total_hadiths', count.toString()],
            (err) => err ? reject(err) : resolve()
        );
    });
}

function getTotalHadithsCount() {
    return new Promise((resolve, reject) => {
        db.get(
            `SELECT value FROM bot_state WHERE key = ?`,
            ['total_hadiths'],
            (err, row) => err ? reject(err) : resolve(row ? parseInt(row.value) : 0)
        );
    });
}

// ═══════════════════════════════════════════════════════════
//  Bot Settings (التوقيت، المنطقة الزمنية - قابلة للتعديل)
// ═══════════════════════════════════════════════════════════

function getSetting(key) {
    return new Promise((resolve, reject) => {
        db.get(
            `SELECT value FROM bot_settings WHERE key = ?`,
            [key],
            (err, row) => {
                if (err) return reject(err);
                resolve(row ? row.value : null);
            }
        );
    });
}

function setSetting(key, value) {
    return new Promise((resolve, reject) => {
        db.run(
            `INSERT OR REPLACE INTO bot_settings (key, value, updated_at) VALUES (?, ?, CURRENT_TIMESTAMP)`,
            [key, value.toString()],
            (err) => err ? reject(err) : resolve()
        );
    });
}

function getAllSettings() {
    return new Promise((resolve, reject) => {
        db.all(
            `SELECT key, value FROM bot_settings`,
            (err, rows) => {
                if (err) return reject(err);
                const settings = {};
                for (const row of rows || []) {
                    settings[row.key] = row.value;
                }
                return resolve(settings);
            }
        );
    });
}

/**
 * جلب الإعدادات الحالية (التوقيت) - مع القيم الافتراضية
 */
async function getScheduleSettings() {
    const settings = await getAllSettings();
    return {
        timezone: settings.timezone || DEFAULT_TIMEZONE,
        hour: parseInt(settings.hour || DEFAULT_HOUR),
        minute: parseInt(settings.minute || DEFAULT_MINUTE)
    };
}

// ═══════════════════════════════════════════════════════════
//  Lifecycle
// ═══════════════════════════════════════════════════════════

async function initialize() {
    if (isInitialized) return;
    await initDatabase();
    await loadSentHadithsSet();
    isInitialized = true;
}

function close() {
    return new Promise((resolve) => db.close(resolve));
}

module.exports = {
    initialize,
    close,
    loadHadiths,
    saveServerChannel,
    getServerChannel,
    deleteServerChannel,
    getAllServerChannels,
    updateServerSchedule,
    markHadithAsSent,
    isHadithSent,
    getSentHadithsCount,
    resetCycle,
    saveTotalHadithsCount,
    getTotalHadithsCount,
    getSetting,
    setSetting,
    getAllSettings,
    getScheduleSettings
};
