/**
 * ═══════════════════════════════════════════════════════════════
 *  بوت أحاديث صحيح البخاري - v4.0
 *  ──────────────────────────────────────────────────────────────
 *  ✅ Slash Commands
 *  ✅ نفس الحديث لكل السيرفرات
 *  ✅ DST تلقائي
 *  ✅ إعدادات مستقلة لكل سيرفر
 *  ✅ فصل السند عن المتن (دقة 93%)
 * ═══════════════════════════════════════════════════════════════
 */

const { Client, GatewayIntentBits, ChannelType, PermissionsBitField, Events } = require('discord.js');
const config = require('./config');
const db = require('./database');
const { normalizeHadith } = require('./hadith-utils');
const { buildHadithEmbed } = require('./embeds');
const { handleInteraction, pickNextHadith } = require('./commands');
const schedule = require('./schedule');

// ═══════════════════════════════════════════════════════════
//  إنشاء عميل Discord
// ═══════════════════════════════════════════════════════════

const client = new Client({
    intents: [
        GatewayIntentBits.Guilds,
        GatewayIntentBits.MessageContent,
        GatewayIntentBits.GuildMessages,
        GatewayIntentBits.GuildMembers
    ]
});

// ═══════════════════════════════════════════════════════════
//  إرسال حديث لسيرفر واحد (نفس الـ ID للكل في نفس اليوم)
// ═══════════════════════════════════════════════════════════

async function sendHadithToGuild(guildConfig) {
    const { guild_id, channel_id, channel_name } = guildConfig;

    try {
        const guild = client.guilds.cache.get(guild_id);
        if (!guild) {
            console.log(`⚠️ السيرفر ${guild_id} غير موجود - حذف الإعدادات`);
            await db.deleteServerChannel(guild_id);
            return false;
        }

        const channel = guild.channels.cache.get(channel_id);
        if (!channel) {
            console.log(`⚠️ القناة ${channel_name} محذوفة - حذف الإعدادات`);
            await db.deleteServerChannel(guild_id);
            return false;
        }

        const me = guild.members.me;
        const perms = channel.permissionsFor(me);
        if (!perms?.has(PermissionsBitField.Flags.SendMessages) ||
            !perms?.has(PermissionsBitField.Flags.EmbedLinks)) {
            console.log(`⚠️ لا توجد صلاحيات في #${channel_name} (${guild.name})`);
            return false;
        }

        // جلب حديث (نفس الـ ID لكل السيرفرات)
        const hadith = await pickNextHadith();
        if (!hadith) {
            console.error('❌ فشل جلب حديث');
            return false;
        }

        const embed = buildHadithEmbed(hadith, {
            sentCount: db.getSentHadithsCount(),
            totalCount: db.loadHadiths().length,
            channelName: channel_name,
            isManual: false
        });

        await channel.send({ embeds: [embed] });
        console.log(`✅ [${guild.name}] -> #${channel_name} (حديث #${hadith.id})`);
        return true;
    } catch (error) {
        console.error(`❌ خطأ في إرسال لـ ${guild_id}:`, error.message);
        return false;
    }
}

// ═══════════════════════════════════════════════════════════
//  أحداث Discord
// ═══════════════════════════════════════════════════════════

client.once(Events.ClientReady, async () => {
    console.log('═══════════════════════════════════════════════');
    console.log(`✅ تم تسجيل الدخول كـ ${client.user.tag}`);
    console.log(`🌍 السيرفرات: ${client.guilds.cache.size}`);

    try {
        await db.initialize();

        const hadiths = db.loadHadiths();
        if (hadiths.length === 0) {
            console.error('❌ فشل تحميل الأحاديث! تأكد من وجود data/bukhari.json');
            process.exit(1);
        }

        await db.saveTotalHadithsCount(hadiths.length);
        console.log(`📚 تم تحميل ${hadiths.length.toLocaleString('ar-EG')} حديث`);

        // تعيين callback للإرسال (نفس الحديث لكل السيرفرات)
        schedule.setSendCallback(sendHadithToGuild);

        // جدولة كل سيرفر بإعداداته الخاصة
        await schedule.scheduleAllGuilds();
        schedule.startDSTWatcher();

        console.log('═══════════════════════════════════════════════');
        console.log('📌 الأوامر المتاحة (Slash):');
        console.log('   /hadith      - حديث عشوائي فوري');
        console.log('   /stats       - إحصائيات التقدم');
        console.log('   /setup       - إعداد القناة + الوقت (مشرفين)');
        console.log('   /settings    - تعديل الوقت/المنطقة (مشرفين)');
        console.log('   /reset       - إعادة الدورة (مشرفين)');
        console.log('   /delete-setup - حذف الإعداد (مشرفين)');
        console.log('   /preview     - معاينة الرسالة (مشرفين)');
        console.log('   /help        - المساعدة');
        console.log('═══════════════════════════════════════════════');
        console.log('💡 كل سيرفر له إعداداته المستقلة!');
        console.log('💡 لا تنس تشغيل: node register-commands.js\n');
    } catch (error) {
        console.error('❌ خطأ في التهيئة:', error);
        process.exit(1);
    }
});

// ── Slash Commands ──
client.on(Events.InteractionCreate, async (interaction) => {
    await handleInteraction(interaction);
});

// ── سيرفر جديد: تسجيل وجدولة ──
client.on(Events.GuildCreate, async (guild) => {
    console.log(`➕ انضمامي لسيرفر جديد: ${guild.name} (${guild.id})`);

    const channel = guild.systemChannel ||
        guild.channels.cache.find(c => c.type === ChannelType.GuildText);

    if (channel?.permissionsFor(guild.members.me)?.has('SendMessages')) {
        const totalHadiths = db.loadHadiths().length;
        const embed = require('./embeds').buildSetupEmbed(guild.name, totalHadiths);
        try {
            await channel.send({
                content: '👋 شكراً لإضافتي!',
                embeds: [embed]
            });
        } catch (e) {}
    }
});

client.on(Events.GuildDelete, async (guild) => {
    console.log(`➖ تم إزالة البوت من: ${guild.name} (${guild.id})`);
    await db.deleteServerChannel(guild.id).catch(() => {});
    schedule.stopGuild(guild.id);
});

// ═══════════════════════════════════════════════════════════
//  معالجة الأخطاء
// ═══════════════════════════════════════════════════════════

process.on('unhandledRejection', (error) => {
    console.error('⚠️ Unhandled promise rejection:', error);
});

process.on('uncaughtException', (error) => {
    console.error('⚠️ Uncaught exception:', error);
});

process.on('SIGINT', async () => {
    console.log('\n🛑 إيقاف البوت...');
    schedule.stopAll();
    await db.close();
    client.destroy();
    process.exit(0);
});

process.on('SIGTERM', async () => {
    console.log('\n🛑 إيقاف البوت (SIGTERM)...');
    schedule.stopAll();
    await db.close();
    client.destroy();
    process.exit(0);
});

// ═══════════════════════════════════════════════════════════
//  تسجيل الدخول
// ═══════════════════════════════════════════════════════════

client.login(config.DISCORD_TOKEN);
