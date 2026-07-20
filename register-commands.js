/**
 * ═══════════════════════════════════════════════════════════════
 *  تسجيل Slash Commands مع Discord API
 * ═══════════════════════════════════════════════════════════════
 *
 *  شغّل هذا الملف مرة واحدة بعد كل تعديل على الأوامر:
 *  node register-commands.js
 */

const { REST, Routes } = require('discord.js');
const { DISCORD_TOKEN, CLIENT_ID } = require('./config');

const commands = [
    // ── /hadith - إرسال حديث عشوائي ──
    {
        name: 'hadith',
        name_localizations: { ar: 'حديث' },
        description: 'إرسال حديث عشوائي من صحيح البخاري',
        description_localizations: { ar: 'إرسال حديث عشوائي من صحيح البخاري' }
    },

    // ── /stats - إحصائيات التقدم ──
    {
        name: 'stats',
        name_localizations: { ar: 'إحصائيات' },
        description: 'عرض إحصائيات تقدم البوت',
        description_localizations: { ar: 'عرض إحصائيات تقدم البوت' }
    },

    // ── /setup - إعداد القناة (للمشرفين) ──
    {
        name: 'setup',
        name_localizations: { ar: 'إعداد' },
        description: 'إعداد البوت واختيار القناة (للمشرفين فقط)',
        description_localizations: { ar: 'إعداد البوت واختيار القناة (للمشرفين فقط)' }
    },

    // ── /reset - إعادة تعيين الدورة (للمشرفين) ──
    {
        name: 'reset',
        name_localizations: { ar: 'إعادة' },
        description: 'إعادة تعيين الدورة (للمشرفين فقط)',
        description_localizations: { ar: 'إعادة تعيين الدورة (للمشرفين فقط)' }
    },

    // ── /delete-setup - حذف إعدادات السيرفر ──
    {
        name: 'delete-setup',
        name_localizations: { ar: 'حذف-الإعداد' },
        description: 'حذف إعدادات البوت من هذا السيرفر (للمشرفين فقط)',
        description_localizations: { ar: 'حذف إعدادات البوت من هذا السيرفر (للمشرفين فقط)' }
    },

    // ── /settings - إعدادات البوت (للمشرفين) ──
    {
        name: 'settings',
        name_localizations: { ar: 'الإعدادات' },
        description: 'عرض وتعديل إعدادات البوت (للمشرفين فقط)',
        description_localizations: { ar: 'عرض وتعديل إعدادات البوت (للمشرفين فقط)' },
        options: [
            {
                name: 'time',
                name_localizations: { ar: 'الوقت' },
                description: 'تغيير وقت الإرسال اليومي (مثال: 13:30)',
                description_localizations: { ar: 'تغيير وقت الإرسال اليومي (مثال: 13:30)' },
                type: 3,  // STRING
                required: false
            },
            {
                name: 'timezone',
                name_localizations: { ar: 'المنطقة' },
                description: 'المنطقة الزمنية (افتراضي: Africa/Cairo)',
                description_localizations: { ar: 'المنطقة الزمنية (افتراضي: Africa/Cairo)' },
                type: 3,
                required: false
            }
        ]
    },

    // ── /help - المساعدة ──
    {
        name: 'help',
        name_localizations: { ar: 'مساعدة' },
        description: 'عرض قائمة الأوامر المتاحة',
        description_localizations: { ar: 'عرض قائمة الأوامر المتاحة' }
    },

    // ── /preview - معاينة الرسالة ──
    {
        name: 'preview',
        name_localizations: { ar: 'معاينة' },
        description: 'معاينة شكل الرسالة اليومية (للمشرفين)',
        description_localizations: { ar: 'معاينة شكل الرسالة اليومية (للمشرفين)' }
    }
];

const rest = new REST({ version: '10' }).setToken(DISCORD_TOKEN);

(async () => {
    try {
        console.log('⏳ جاري تسجيل الأوامر...');

        // Global registration (يستغرق حتى ساعة للظهور)
        await rest.put(
            Routes.applicationCommands(CLIENT_ID),
            { body: commands }
        );

        console.log(`✅ تم تسجيل ${commands.length} أمر بنجاح!`);
        console.log('📋 الأوامر المسجلة:');
        for (const cmd of commands) {
            console.log(`   /${cmd.name} - ${cmd.description}`);
        }
    } catch (error) {
        console.error('❌ خطأ في التسجيل:', error);
    }
})();
