/**
 * ═══════════════════════════════════════════════════════════════
 *  معالج Slash Commands - v3
 * ═══════════════════════════════════════════════════════════════
 */

const { PermissionsBitField, ChannelType, ActionRowBuilder, StringSelectMenuBuilder, ComponentType, MessageFlags } = require('discord.js');
const db = require('./database');
const { normalizeHadith } = require('./hadith-utils');
const embeds = require('./embeds');
const schedule = require('./schedule');
const { COLORS, COOLDOWNS, HADITH_BOOK_NAME_AR } = require('./config');

// ═══════════════════════════════════════════════════════════
//  أدوات مساعدة
// ═══════════════════════════════════════════════════════════

function isAdminOrManager(member) {
    if (!member) return false;
    return member.permissions.has(PermissionsBitField.Flags.Administrator) ||
           member.permissions.has(PermissionsBitField.Flags.ManageGuild);
}

const cooldowns = new Map();

function checkCooldown(userId, command, cooldownMs) {
    const key = `${userId}_${command}`;
    const now = Date.now();
    const last = cooldowns.get(key) || 0;

    if (now - last < cooldownMs) {
        const remaining = Math.ceil((cooldownMs - (now - last)) / 1000);
        return { onCooldown: true, remaining };
    }

    cooldowns.set(key, now);
    return { onCooldown: false };
}

function replyError(interaction, title, description) {
    return interaction.reply({
        embeds: [embeds.buildErrorEmbed(title, description)],
        flags: MessageFlags.Ephemeral
    });
}

function replyInfo(interaction, title, description, color, ephemeral = false) {
    return interaction.reply({
        embeds: [embeds.buildInfoEmbed(title, description, color)],
        flags: ephemeral ? MessageFlags.Ephemeral : undefined
    });
}

// ═══════════════════════════════════════════════════════════
//  اختيار حديث عشوائي (نفس الـ ID لكل السيرفرات)
// ═══════════════════════════════════════════════════════════

async function pickNextHadith() {
    const allHadiths = db.loadHadiths();
    if (allHadiths.length === 0) return null;

    const sentCount = db.getSentHadithsCount();
    const totalCount = allHadiths.length;

    // إذا انتهت الدورة، نُعيدها
    if (sentCount >= totalCount) {
        console.log('🔄 إعادة تدوير الدورة...');
        await db.resetCycle();
    }

    // بناء قائمة الأحاديث غير المرسلة
    const unsentHadiths = [];
    for (const h of allHadiths) {
        if (!db.isHadithSent(h.id)) {
            unsentHadiths.push(h);
        }
    }

    if (unsentHadiths.length === 0) {
        await db.resetCycle();
        return pickNextHadith();
    }

    // اختيار عشوائي
    const randomIndex = Math.floor(Math.random() * unsentHadiths.length);
    const selected = unsentHadiths[randomIndex];

    const normalized = normalizeHadith(selected);
    await db.markHadithAsSent(selected.id);
    await db.saveTotalHadithsCount(totalCount);

    return normalized;
}

// ═══════════════════════════════════════════════════════════
//  /setup - مع اختيار الوقت أثناء الإعداد
// ═══════════════════════════════════════════════════════════

async function setupCommand(interaction) {
    if (!isAdminOrManager(interaction.member)) {
        return replyError(interaction, '⛔ صلاحية مطلوبة',
            'هذا الأمر متاح فقط للمشرفين (Administrator أو Manage Server).');
    }

    await interaction.deferReply({ ephemeral: true });

    try {
        const existing = await db.getServerChannel(interaction.guild.id);
        if (existing) {
            // عرض الإعدادات الحالية + خيار لتعديل الوقت
            return showExistingSetup(interaction, existing);
        }

        const textChannels = interaction.guild.channels.cache
            .filter(c => c.type === ChannelType.GuildText &&
                c.permissionsFor(interaction.guild.members.me)?.has(['ViewChannel', 'SendMessages', 'EmbedLinks']))
            .map(c => ({
                label: `#${c.name}`.substring(0, 100),
                value: c.id,
                description: c.topic?.substring(0, 100) || `قناة: #${c.name}`
            }))
            .slice(0, 25);

        if (textChannels.length === 0) {
            return interaction.editReply({
                embeds: [embeds.buildErrorEmbed('❌ لا توجد قنوات صالحة',
                    'لا توجد قنوات نصية أستطيع الإرسال فيها. تأكد من صلاحياتي.')]
            });
        }

        const totalHadiths = db.loadHadiths().length;
        const menuRow = new ActionRowBuilder().addComponents(
            new StringSelectMenuBuilder()
                .setCustomId('select_channel')
                .setPlaceholder('📌 اختر القناة للإرسال فيها...')
                .addOptions(textChannels)
        );

        const setupMessage = await interaction.editReply({
            embeds: [embeds.buildSetupEmbed(interaction.guild.name, totalHadiths)],
            components: [menuRow]
        });

        const collector = setupMessage.createMessageComponentCollector({
            componentType: ComponentType.StringSelect,
            time: 60_000
        });

        collector.on('collect', async (menuInteraction) => {
            if (!menuInteraction.isStringSelectMenu()) return;

            if (!isAdminOrManager(menuInteraction.member)) {
                return menuInteraction.reply({
                    content: '⛔ هذا الإعداد متاح فقط للمشرفين!',
                    flags: MessageFlags.Ephemeral
                });
            }

            const channelId = menuInteraction.values[0];
            const channel = interaction.guild.channels.cache.get(channelId);

            if (!channel) {
                return menuInteraction.reply({
                    content: '❌ القناة غير موجودة!',
                    flags: MessageFlags.Ephemeral
                });
            }

            // حفظ مع الإعدادات الافتراضية (13:00 Africa/Cairo)
            await db.saveServerChannel(interaction.guild.id, channelId, channel.name, {
                hour: 13,
                minute: 0,
                timezone: 'Africa/Cairo'
            });

            // جدولة السيرفر
            await schedule.rescheduleGuild(interaction.guild.id);

            await menuInteraction.update({
                embeds: [embeds.buildSetupSuccessEmbed(channel, menuInteraction.user, totalHadiths, {
                    hour: 13, minute: 0, timezone: 'Africa/Cairo'
                })],
                components: []
            });

            console.log(`✅ تم إعداد ${interaction.guild.name} -> #${channel.name} (الافتراضي 13:00)`);
        });

        collector.on('end', async (collected) => {
            if (collected.size === 0) {
                const timeoutEmbed = embeds.buildErrorEmbed('⏰ انتهى الوقت',
                    'لم تختر أي قناة. استخدم `/setup` للمحاولة مرة أخرى.');
                try {
                    await interaction.editReply({ embeds: [timeoutEmbed], components: [] });
                } catch (e) {}
            }
        });

    } catch (error) {
        console.error('خطأ في setup:', error);
        await interaction.editReply({
            embeds: [embeds.buildErrorEmbed('❌ حدث خطأ', 'فشل إعداد البوت. حاول مرة أخرى.')]
        }).catch(() => {});
    }
}

async function showExistingSetup(interaction, existing) {
    const timeStr = `${String(existing.daily_hour).padStart(2, '0')}:${String(existing.daily_minute).padStart(2, '0')}`;
    const nextRun = schedule.getNextRun(existing.daily_hour, existing.daily_minute, existing.timezone);
    const nextRunStr = nextRun.toLocaleString('ar-EG', {
        timeZone: existing.timezone,
        weekday: 'long',
        hour: '2-digit',
        minute: '2-digit'
    });

    return interaction.editReply({
        embeds: [{
            color: 0xf39c12,
            title: '⚙️ البوت مهيأ مسبقاً',
            description: `البوت مُعد للإرسال في <#${existing.channel_id}>`,
            fields: [
                { name: '📌 القناة الحالية', value: `#${existing.channel_name}`, inline: true },
                { name: '⏰ الوقت الحالي', value: `\`${timeStr}\``, inline: true },
                { name: '🌍 المنطقة الزمنية', value: `\`${existing.timezone}\``, inline: true },
                { name: '⏭️ الإرسال القادم', value: `\`${nextRunStr}\``, inline: false },
                { name: '🔄 لتعديل الوقت', value: 'استخدم `/settings time:14:30`', inline: false },
                { name: '🗑️ لتغيير القناة', value: 'استخدم `/delete-setup` ثم `/setup`', inline: false }
            ],
            timestamp: new Date().toISOString()
        }]
    });
}

// ═══════════════════════════════════════════════════════════
//  /hadith
// ═══════════════════════════════════════════════════════════

async function hadithCommand(interaction) {
    const cd = checkCooldown(interaction.user.id, 'hadith', COOLDOWNS.HADITH);
    if (cd.onCooldown) {
        return replyInfo(interaction, '⏳ انتظر قليلاً',
            `يمكنك طلب حديث جديد بعد **${cd.remaining} ثانية**`,
            COLORS.WARNING, true);
    }

    await interaction.deferReply();

    try {
        const config = await db.getServerChannel(interaction.guild.id);
        if (!config) {
            return interaction.editReply({
                embeds: [embeds.buildErrorEmbed('⚠️ البوت غير مهيأ',
                    'يجب على المشرف استخدام `/setup` لاختيار القناة أولاً.')]
            });
        }

        const result = await pickNextHadith();
        if (!result) {
            return interaction.editReply({
                embeds: [embeds.buildErrorEmbed('❌ خطأ', 'حدث خطأ في جلب الحديث.')]
            });
        }

        const sent = db.getSentHadithsCount();
        const total = db.loadHadiths().length;
        const embed = embeds.buildHadithEmbed(result, {
            sentCount: sent,
            totalCount: total,
            channelName: config.channel_name,
            isManual: true
        });

        await interaction.editReply({ embeds: [embed] });

        if (sent >= total) {
            await interaction.channel.send('🎉 **تم الانتهاء من جميع الأحاديث!** ستبدأ دورة جديدة غداً إن شاء الله.');
        }
    } catch (error) {
        console.error('خطأ في hadith:', error);
        await interaction.editReply({
            embeds: [embeds.buildErrorEmbed('❌ خطأ', 'حدث خطأ أثناء جلب الحديث.')]
        }).catch(() => {});
    }
}

// ═══════════════════════════════════════════════════════════
//  /stats
// ═══════════════════════════════════════════════════════════

async function statsCommand(interaction) {
    const cd = checkCooldown(interaction.user.id, 'stats', COOLDOWNS.STATS);
    if (cd.onCooldown) {
        return replyInfo(interaction, '⏳ انتظر قليلاً',
            `يمكنك طلب الإحصائيات بعد **${cd.remaining} ثانية**`,
            COLORS.WARNING, true);
    }

    await interaction.deferReply();

    try {
        const config = await db.getServerChannel(interaction.guild.id);
        if (!config) {
            return interaction.editReply({
                embeds: [embeds.buildErrorEmbed('⚠️ البوت غير مهيأ',
                    'يجب على المشرف استخدام `/setup` أولاً.')]
            });
        }

        const total = db.loadHadiths().length;
        const sent = db.getSentHadithsCount();
        const remaining = total - sent;
        const progressPercent = total > 0 ? ((sent / total) * 100).toFixed(1) : '0.0';

        const settings = await db.getScheduleSettings();
        const timeStr = `${String(settings.hour).padStart(2, '0')}:${String(settings.minute).padStart(2, '0')}`;
        const scheduleInfo = `${timeStr} (${settings.timezone})`;

        const embed = embeds.buildStatsEmbed({
            sentCount: sent,
            totalCount: total,
            remaining,
            progressPercent,
            channelName: config.channel_name,
            guildName: interaction.guild.name,
            scheduleInfo
        });

        await interaction.editReply({ embeds: [embed] });
    } catch (error) {
        console.error('خطأ في stats:', error);
        await interaction.editReply({
            embeds: [embeds.buildErrorEmbed('❌ خطأ', 'حدث خطأ أثناء جلب الإحصائيات.')]
        }).catch(() => {});
    }
}

// ═══════════════════════════════════════════════════════════
//  /reset
// ═══════════════════════════════════════════════════════════

async function resetCommand(interaction) {
    if (!isAdminOrManager(interaction.member)) {
        return replyError(interaction, '⛔ صلاحية مطلوبة', 'هذا الأمر متاح فقط للمشرفين.');
    }

    await interaction.deferReply({ ephemeral: true });

    try {
        await db.resetCycle();
        const total = db.loadHadiths().length;
        return interaction.editReply({
            embeds: [embeds.buildInfoEmbed('✅ تم إعادة التعيين',
                `تم بدء دورة جديدة من **${total.toLocaleString('ar-EG')}** حديث.`,
                COLORS.SUCCESS)]
        });
    } catch (error) {
        console.error('خطأ في reset:', error);
        return interaction.editReply({
            embeds: [embeds.buildErrorEmbed('❌ خطأ', 'فشل إعادة التعيين.')]
        });
    }
}

// ═══════════════════════════════════════════════════════════
//  /delete-setup
// ═══════════════════════════════════════════════════════════

async function deleteSetupCommand(interaction) {
    if (!isAdminOrManager(interaction.member)) {
        return replyError(interaction, '⛔ صلاحية مطلوبة', 'هذا الأمر متاح فقط للمشرفين.');
    }

    await interaction.deferReply({ ephemeral: true });

    try {
        await db.deleteServerChannel(interaction.guild.id);
        return interaction.editReply({
            embeds: [embeds.buildInfoEmbed('🗑️ تم الحذف',
                'تم حذف إعدادات البوت. استخدم `/setup` لإعادة التهيئة.',
                COLORS.WARNING)]
        });
    } catch (error) {
        console.error('خطأ في delete-setup:', error);
        return interaction.editReply({
            embeds: [embeds.buildErrorEmbed('❌ خطأ', 'فشل حذف الإعدادات.')]
        });
    }
}

// ═══════════════════════════════════════════════════════════
//  /settings - تعديل إعدادات سيرفر واحد فقط
// ═══════════════════════════════════════════════════════════

async function settingsCommand(interaction) {
    if (!isAdminOrManager(interaction.member)) {
        return replyError(interaction, '⛔ صلاحية مطلوبة', 'هذا الأمر متاح فقط للمشرفين.');
    }

    await interaction.deferReply({ ephemeral: true });

    try {
        const config = await db.getServerChannel(interaction.guild.id);
        if (!config) {
            return interaction.editReply({
                embeds: [embeds.buildErrorEmbed('⚠️ البوت غير مهيأ',
                    'يجب إعداد البوت أولاً باستخدام `/setup`')]
            });
        }

        const timeArg = interaction.options.getString('time');
        const timezoneArg = interaction.options.getString('timezone');

        // إذا لم يتم تمرير أي شيء، عرض الإعدادات الحالية
        if (!timeArg && !timezoneArg) {
            return showCurrentSettings(interaction, config);
        }

        // تعديل الإعدادات الخاصة بهذا السيرفر فقط
        const updates = {};
        if (timeArg) {
            const parsed = parseTimeString(timeArg);
            if (!parsed) {
                return interaction.editReply({
                    embeds: [embeds.buildErrorEmbed('❌ صيغة خاطئة',
                        'الوقت يجب أن يكون بصيغة `HH:MM` (مثال: `13:30` أو `9:00`)')]
                });
            }
            updates.hour = parsed.hour;
            updates.minute = parsed.minute;
        }

        if (timezoneArg) {
            const validTimezones = [
                'Africa/Cairo', 'Asia/Riyadh', 'Asia/Dubai', 'Asia/Kuwait',
                'Asia/Baghdad', 'Asia/Damascus', 'Asia/Jordan', 'Asia/Beirut',
                'Africa/Algiers', 'Africa/Tunis', 'Africa/Casablanca',
                'Europe/Istanbul', 'Asia/Qatar', 'Asia/Bahrain', 'Asia/Muscat',
                'UTC'
            ];

            if (!validTimezones.includes(timezoneArg)) {
                return interaction.editReply({
                    embeds: [embeds.buildErrorEmbed('❌ منطقة زمنية غير مدعومة',
                        `المناطق المدعومة:\n\`${validTimezones.join('`, `')}\``)]
                });
            }

            updates.timezone = timezoneArg;
        }

        // حفظ التعديلات في DB
        await db.updateServerSchedule(interaction.guild.id, updates);

        // إعادة جدولة هذا السيرفر فقط
        await schedule.rescheduleGuild(interaction.guild.id);

        // جلب الإعدادات المحدثة
        const newConfig = await db.getServerChannel(interaction.guild.id);
        const timeStr = `${String(newConfig.daily_hour).padStart(2, '0')}:${String(newConfig.daily_minute).padStart(2, '0')}`;

        // حساب الإرسال القادم
        const nextRun = schedule.getNextRun(newConfig.daily_hour, newConfig.daily_minute, newConfig.timezone);
        const nextRunStr = nextRun.toLocaleString('ar-EG', {
            timeZone: newConfig.timezone,
            weekday: 'long',
            hour: '2-digit',
            minute: '2-digit'
        });

        return interaction.editReply({
            embeds: [{
                color: 0x2ecc71,
                title: '✅ تم تحديث إعدادات هذا السيرفر',
                description: `التغييرات ستُطبق على **<#${newConfig.channel_id}>** فقط`,
                fields: [
                    { name: '⏰ الوقت الجديد', value: `\`${timeStr}\``, inline: true },
                    { name: '🌍 المنطقة الزمنية', value: `\`${newConfig.timezone}\``, inline: true },
                    { name: '⏭️ الإرسال القادم', value: `\`${nextRunStr}\``, inline: false },
                    { name: 'ℹ️ ملاحظة', value: 'كل سيرفر له إعدادات مستقلة - لن تتأثر السيرفرات الأخرى', inline: false }
                ],
                timestamp: new Date().toISOString()
            }]
        });

    } catch (error) {
        console.error('خطأ في settings:', error);
        return interaction.editReply({
            embeds: [embeds.buildErrorEmbed('❌ خطأ', 'فشل تحديث الإعدادات.')]
        });
    }
}

async function showCurrentSettings(interaction, config) {
    const timeStr = `${String(config.daily_hour).padStart(2, '0')}:${String(config.daily_minute).padStart(2, '0')}`;

    const now = new Date();
    const isDST = schedule.isEgyptDST(now);

    // حساب الوقت الحالي في المنطقة
    const currentTime = now.toLocaleString('ar-EG', {
        timeZone: config.timezone,
        hour: '2-digit',
        minute: '2-digit',
        weekday: 'long'
    });

    // حساب الإرسال القادم
    const nextRunDate = schedule.getNextRun(config.daily_hour, config.daily_minute, config.timezone);
    const nextRun = nextRunDate.toLocaleString('ar-EG', {
        timeZone: config.timezone,
        weekday: 'long',
        hour: '2-digit',
        minute: '2-digit'
    });

    return interaction.editReply({
        embeds: [{
            color: 0x0d6f6f,
            title: `⚙️ إعدادات سيرفر ${interaction.guild.name}`,
            description: 'يمكنك تعديل هذه الإعدادات لهذا السيرفر فقط',
            fields: [
                { name: '📌 القناة', value: `<#${config.channel_id}>`, inline: true },
                { name: '⏰ وقت الإرسال', value: `\`${timeStr}\``, inline: true },
                { name: '🌍 المنطقة الزمنية', value: `\`${config.timezone}\``, inline: true },
                { name: '☀️ التوقيت الصيفي', value: isDST ? '✅ مُفعّل (UTC+3)' : '❌ غير مُفعّل (UTC+2)', inline: true },
                { name: '⏰ الوقت الحالي', value: `\`${currentTime}\``, inline: true },
                { name: '⏭️ الإرسال القادم', value: `\`${nextRun}\``, inline: true }
            ],
            footer: { text: '💡 DST يتعدل تلقائياً • كل سيرفر له إعدادات مستقلة' },
            timestamp: new Date().toISOString()
        }]
    });
}

function parseTimeString(str) {
    const match = /^(\d{1,2}):(\d{2})$/.exec(str.trim());
    if (!match) return null;

    const hour = parseInt(match[1]);
    const minute = parseInt(match[2]);

    if (hour < 0 || hour > 23) return null;
    if (minute < 0 || minute > 59) return null;

    return { hour, minute };
}

// ═══════════════════════════════════════════════════════════
//  /help
// ═══════════════════════════════════════════════════════════

async function helpCommand(interaction) {
    return interaction.reply({
        embeds: [embeds.buildHelpEmbed()],
        flags: MessageFlags.Ephemeral
    });
}

// ═══════════════════════════════════════════════════════════
//  /preview - معاينة شكل الرسالة
// ═══════════════════════════════════════════════════════════

async function previewCommand(interaction) {
    if (!isAdminOrManager(interaction.member)) {
        return replyError(interaction, '⛔ صلاحية مطلوبة', 'هذا الأمر متاح فقط للمشرفين.');
    }

    await interaction.deferReply({ ephemeral: true });

    try {
        const allHadiths = db.loadHadiths();
        if (allHadiths.length === 0) {
            return interaction.editReply({
                embeds: [embeds.buildErrorEmbed('❌ خطأ', 'لا توجد أحاديث متاحة.')]
            });
        }

        // اختر أول حديث للمعاينة
        const firstHadith = normalizeHadith(allHadiths[0]);
        const embed = embeds.buildHadithEmbed(firstHadith, {
            sentCount: 1,
            totalCount: allHadiths.length,
            isPreview: true
        });

        return interaction.editReply({
            content: '👁️ هذه معاينة لشكل الرسالة اليومية (حديث #1):',
            embeds: [embed]
        });
    } catch (error) {
        console.error('خطأ في preview:', error);
        return interaction.editReply({
            embeds: [embeds.buildErrorEmbed('❌ خطأ', 'فشل عرض المعاينة.')]
        });
    }
}

// ═══════════════════════════════════════════════════════════
//  المُوجِّه الرئيسي
// ═══════════════════════════════════════════════════════════

const COMMAND_HANDLERS = {
    hadith: hadithCommand,
    حديث: hadithCommand,
    stats: statsCommand,
    إحصائيات: statsCommand,
    setup: setupCommand,
    إعداد: setupCommand,
    reset: resetCommand,
    إعادة: resetCommand,
    'delete-setup': deleteSetupCommand,
    'حذف-الإعداد': deleteSetupCommand,
    settings: settingsCommand,
    الإعدادات: settingsCommand,
    help: helpCommand,
    مساعدة: helpCommand,
    preview: previewCommand,
    معاينة: previewCommand
};

async function handleInteraction(interaction) {
    if (!interaction.isChatInputCommand()) return;

    const handler = COMMAND_HANDLERS[interaction.commandName];
    if (!handler) {
        return interaction.reply({
            embeds: [embeds.buildErrorEmbed('❌ أمر غير معروف',
                `الأمر \`${interaction.commandName}\` غير موجود. استخدم \`/help\``)],
            flags: MessageFlags.Ephemeral
        });
    }

    try {
        await handler(interaction);
    } catch (error) {
        console.error(`خطأ في تنفيذ /${interaction.commandName}:`, error);
        try {
            const reply = {
                embeds: [embeds.buildErrorEmbed('❌ خطأ', 'حدث خطأ أثناء تنفيذ الأمر.')],
                flags: MessageFlags.Ephemeral
            };
            if (interaction.deferred || interaction.replied) {
                await interaction.editReply(reply);
            } else {
                await interaction.reply(reply);
            }
        } catch (e) {}
    }
}

module.exports = {
    handleInteraction,
    isAdminOrManager,
    pickNextHadith
};
