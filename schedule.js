/**
 * ═══════════════════════════════════════════════════════════════
 *  إدارة الجدولة - مع DST تلقائي + جدولة لكل سيرفر
 * ═══════════════════════════════════════════════════════════════
 *
 *  كل سيرفر له cron مستقل
 *  عند تغيير الإعدادات، نُعيد جدولة السيرفر المتأثر فقط
 */

const cron = require('node-cron');
const db = require('./database');

// ═══════════════════════════════════════════════════════════
//  DST (التوقيت الصيفي المصري)
// ═══════════════════════════════════════════════════════════

function isEgyptDST(date) {
    const year = date.getFullYear();
    const month = date.getMonth();

    if (month < 3 || month > 9) return false;
    if (month > 3 && month < 9) return true;

    if (month === 3) {
        const lastThursday = getLastThursdayOfMonth(year, 3);
        const dstStart = new Date(year, 3, lastThursday, 0, 0, 0);
        return date >= dstStart;
    }

    if (month === 9) {
        const lastThursday = getLastThursdayOfMonth(year, 9);
        const dstEnd = new Date(year, 9, lastThursday, 0, 0, 0);
        return date < dstEnd;
    }

    return false;
}

function getLastThursdayOfMonth(year, month) {
    const lastDay = new Date(year, month + 1, 0).getDate();
    for (let day = lastDay; day >= 1; day--) {
        const date = new Date(year, month, day);
        if (date.getDay() === 4) return day;
    }
    return lastDay;
}

// ═══════════════════════════════════════════════════════════
//  إدارة cron tasks لكل سيرفر
// ═══════════════════════════════════════════════════════════

const guildTasks = new Map();  // guild_id -> cron task

// مرجع لدالة الإرسال (يتم تعيينها من index.js)
let sendCallback = null;

function buildCronExpression(hour, minute) {
    return `${minute} ${hour} * * *`;
}

/**
 * تعيين دالة الإرسال الموحدة
 */
function setSendCallback(fn) {
    sendCallback = fn;
}

/**
 * جدولة سيرفر واحد
 */
function scheduleGuild(guildConfig) {
    const { guild_id, daily_hour, daily_minute, timezone } = guildConfig;

    // إيقاف المهمة السابقة إن وجدت
    stopGuild(guild_id);

    const cronExpr = buildCronExpression(daily_hour, daily_minute);

    try {
        const task = cron.schedule(cronExpr, async () => {
            const timeStr = `${String(daily_hour).padStart(2, '0')}:${String(daily_minute).padStart(2, '0')}`;
            console.log(`\n⏰ [${guild_id}] وقت الإرسال المجدول (${timeStr} ${timezone})`);
            if (sendCallback) {
                await sendCallback(guildConfig);
            } else {
                console.error('❌ sendCallback غير معيّن');
            }
        }, {
            timezone
        });

        guildTasks.set(guild_id, task);
        const timeStr = `${String(daily_hour).padStart(2, '0')}:${String(daily_minute).padStart(2, '0')}`;
        console.log(`   ✅ جدولة ${guild_id}: ${timeStr} @ ${timezone}`);
        return task;
    } catch (error) {
        console.error(`   ❌ فشل جدولة ${guild_id}:`, error.message);
        return null;
    }
}

/**
 * إيقاف مهمة سيرفر
 */
function stopGuild(guildId) {
    const task = guildTasks.get(guildId);
    if (task) {
        task.stop();
        guildTasks.delete(guildId);
    }
}

/**
 * إعادة جدولة سيرفر واحد
 */
async function rescheduleGuild(guildId) {
    const config = await db.getServerChannel(guildId);
    if (config) {
        scheduleGuild(config);
        return config;
    } else {
        stopGuild(guildId);
        return null;
    }
}

/**
 * جدولة جميع السيرفرات
 */
async function scheduleAllGuilds() {
    const configs = await db.getAllServerChannels();
    console.log(`\n⏰ جاري جدولة ${configs.length} سيرفر...`);
    for (const config of configs) {
        scheduleGuild(config);
    }
    console.log(`✅ تم جدولة ${configs.length} سيرفر\n`);
}

/**
 * إعادة جدولة كل السيرفرات
 */
async function rescheduleAll() {
    for (const task of guildTasks.values()) {
        task.stop();
    }
    guildTasks.clear();
    await scheduleAllGuilds();
}

/**
 * حساب وقت الإرسال القادم لسيرفر
 */
function getNextRun(hour, minute, timezone) {
    const now = new Date();
    const formatter = new Intl.DateTimeFormat('en-US', {
        timeZone: timezone,
        year: 'numeric', month: '2-digit', day: '2-digit',
        hour: '2-digit', minute: '2-digit', second: '2-digit',
        hour12: false
    });

    const parts = formatter.formatToParts(now);
    const get = (type) => parts.find(p => p.type === type)?.value;

    const nowInTz = new Date(
        parseInt(get('year')),
        parseInt(get('month')) - 1,
        parseInt(get('day')),
        parseInt(get('hour')),
        parseInt(get('minute')),
        parseInt(get('second'))
    );

    const next = new Date(nowInTz);
    next.setHours(hour, minute, 0, 0);

    if (next <= nowInTz) {
        next.setDate(next.getDate() + 1);
    }

    return next;
}

// ═══════════════════════════════════════════════════════════
//  DST Watcher
// ═══════════════════════════════════════════════════════════

let dstWatcher = null;

function startDSTWatcher() {
    if (dstWatcher) {
        clearInterval(dstWatcher);
    }

    let lastDSTState = isEgyptDST(new Date());

    dstWatcher = setInterval(() => {
        const currentDSTState = isEgyptDST(new Date());
        if (currentDSTState !== lastDSTState) {
            console.log(`\n🔄 تم اكتشاف تغيير DST: ${lastDSTState ? 'صيفي -> شتوي' : 'شتوي -> صيفي'}`);
            lastDSTState = currentDSTState;
            rescheduleAll();
        }
    }, 60 * 60 * 1000);

    console.log('👁️ DST Watcher مفعّل');
}

function stopDSTWatcher() {
    if (dstWatcher) {
        clearInterval(dstWatcher);
        dstWatcher = null;
    }
}

/**
 * إيقاف الكل
 */
function stopAll() {
    for (const task of guildTasks.values()) {
        task.stop();
    }
    guildTasks.clear();
    stopDSTWatcher();
}

module.exports = {
    isEgyptDST,
    scheduleGuild,
    stopGuild,
    rescheduleGuild,
    scheduleAllGuilds,
    rescheduleAll,
    getNextRun,
    startDSTWatcher,
    stopDSTWatcher,
    stopAll,
    setSendCallback
};
