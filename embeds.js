/**
 * ═══════════════════════════════════════════════════════════════
 *  بناء الرسائل (Embeds) - تصميم احترافي v3
 * ═══════════════════════════════════════════════════════════════
 */

const { EmbedBuilder, ActionRowBuilder, ButtonBuilder, ButtonStyle } = require('discord.js');
const { COLORS, EMBED_LIMITS, HADITH_BOOK_NAME_AR } = require('./config');

// ═══════════════════════════════════════════════════════════
//  أدوات مساعدة
// ═══════════════════════════════════════════════════════════

function truncate(text, maxLength) {
    if (!text) return '';
    if (text.length <= maxLength) return text;
    return text.substring(0, maxLength - 3) + '...';
}

function getContinuationHint(text, maxLength) {
    return text && text.length > maxLength ? '\n\n*...تم اختصار النص، راجع المصدر للحديث كاملاً*' : '';
}

// ═══════════════════════════════════════════════════════════
//  بناء embed الحديث الرئيسي
// ═══════════════════════════════════════════════════════════

function buildHadithEmbed(hadith, options = {}) {
    const {
        sentCount = 0,
        totalCount = 0,
        channelName = null,
        isManual = false,
        isPreview = false
    } = options;

    const isSeparated = hadith.sanad && hadith.matn && hadith.sanad !== hadith.matn;

    // ── اللون ──
    let color = COLORS.DAILY;
    if (isPreview) color = COLORS.INFO;
    else if (isManual) color = COLORS.GOLD;

    const embed = new EmbedBuilder()
        .setColor(color)
        .setTimestamp();

    // ── العنوان ──
    if (isPreview) {
        embed.setTitle(`👁️ معاينة | حديث #${hadith.id}`);
    } else if (isManual) {
        embed.setTitle(`📖 حديث #${hadith.id} من ${HADITH_BOOK_NAME_AR}`);
    } else {
        embed.setTitle(`📖 اليوم #${sentCount} | حديث #${hadith.id}`);
    }

    // ── اسم الراوي ──
    if (hadith.narratorArabic) {
        embed.setAuthor({
            name: `الراوي: ${hadith.narratorArabic}`,
            iconURL: 'https://cdn-icons-png.flaticon.com/512/3233/3233033.png'
        });
    }

    // ══════════════════════════════════════════════════════
    //  المتن
    // ══════════════════════════════════════════════════════
    const matnMax = EMBED_LIMITS.FIELD_VALUE - 100;
    const matnText = hadith.matn || hadith.sanad || '...';
    const truncatedMatn = truncate(matnText, matnMax);

    if (isSeparated) {
        embed.addFields({
            name: '📜 المتن',
            value: `> ${truncatedMatn.replace(/\n/g, '\n> ')}`,
            inline: false
        });

        const sanadText = truncate(hadith.sanad, 800);
        embed.addFields({
            name: '🔗 السند',
            value: `*${sanadText}*`,
            inline: false
        });
    } else {
        const fullText = truncate(matnText, 1900);
        embed.setDescription(`> ${fullText.replace(/\n/g, '\n> ')}`);
    }

    // ══════════════════════════════════════════════════════
    //  الترجمة الإنجليزية
    // ══════════════════════════════════════════════════════
    if (hadith.englishText) {
        const engText = truncate(hadith.englishText, 800);
        embed.addFields({
            name: '🌐 English Translation',
            value: `*${engText}*`,
            inline: false
        });
    }

    // ══════════════════════════════════════════════════════
    //  Footer
    // ══════════════════════════════════════════════════════
    const footerParts = [`${HADITH_BOOK_NAME_AR} • حديث #${hadith.id}`];
    if (channelName) footerParts.push(`📍 #${channelName}`);
    if (isPreview) footerParts.push('👁️ معاينة');

    embed.setFooter({
        text: footerParts.join(' • '),
        iconURL: 'https://cdn-icons-png.flaticon.com/512/3652/3652191.png'
    });

    return embed;
}

// ═══════════════════════════════════════════════════════════
//  أزرار
// ═══════════════════════════════════════════════════════════

function buildHadithButtons(hadithId) {
    return new ActionRowBuilder().addComponents(
        new ButtonBuilder()
            .setLabel('المصدر الأصلي')
            .setStyle(ButtonStyle.Link)
            .setURL(`https://sunnah.com/bukhari:${hadithId}`)
            .setEmoji('🔗')
    );
}

// ═══════════════════════════════════════════════════════════
//  embed الإحصائيات
// ═══════════════════════════════════════════════════════════

function buildStatsEmbed(stats) {
    const {
        sentCount,
        totalCount,
        remaining,
        progressPercent,
        channelName,
        guildName,
        scheduleInfo
    } = stats;

    const embed = new EmbedBuilder()
        .setColor(COLORS.INFO)
        .setTitle('📊 إحصائيات بوت الأحاديث')
        .setDescription(`**${guildName || 'هذا السيرفر'}**`)
        .addFields(
            {
                name: '📚 إجمالي الأحاديث',
                value: `\`${totalCount.toLocaleString('ar-EG')}\` حديث`,
                inline: true
            },
            {
                name: '✅ الأحاديث المرسلة',
                value: `\`${sentCount.toLocaleString('ar-EG')}\` حديث`,
                inline: true
            },
            {
                name: '⏳ المتبقي',
                value: `\`${remaining.toLocaleString('ar-EG')}\` حديث`,
                inline: true
            },
            {
                name: '📈 نسبة التقدم',
                value: createProgressBar(progressPercent) + `\n**${progressPercent}%**`,
                inline: false
            },
            {
                name: '📌 القناة المستهدفة',
                value: channelName ? `#${channelName}` : 'غير مُعيّن',
                inline: true
            },
            {
                name: '⏰ وقت الإرسال',
                value: scheduleInfo || 'غير مُعيّن',
                inline: true
            }
        )
        .setFooter({ text: HADITH_BOOK_NAME_AR })
        .setTimestamp();

    return embed;
}

function createProgressBar(percent) {
    const filled = Math.round(percent / 10);
    const empty = 10 - filled;
    return '🟩'.repeat(filled) + '⬜'.repeat(empty);
}

// ═══════════════════════════════════════════════════════════
//  embed الإعدادات
// ═══════════════════════════════════════════════════════════

function buildSettingsEmbed(settings) {
    const { timezone, hour, minute, currentTime, nextRun, isDST } = settings;

    return new EmbedBuilder()
        .setColor(COLORS.PRIMARY)
        .setTitle('⚙️ إعدادات البوت')
        .setDescription('يمكنك تعديل هذه الإعدادات باستخدام الأمر `/settings`')
        .addFields(
            {
                name: '🕐 وقت الإرسال الحالي',
                value: `\`${String(hour).padStart(2, '0')}:${String(minute).padStart(2, '0')}\``,
                inline: true
            },
            {
                name: '🌍 المنطقة الزمنية',
                value: `\`${timezone}\``,
                inline: true
            },
            {
                name: '☀️ التوقيت الصيفي',
                value: isDST ? '✅ مُفعّل (UTC+3)' : '❌ غير مُفعّل (UTC+2)',
                inline: true
            },
            {
                name: '⏰ الوقت الحالي',
                value: `\`${currentTime}\``,
                inline: true
            },
            {
                name: '⏭️ الإرسال القادم',
                value: `\`${nextRun}\``,
                inline: true
            }
        )
        .setFooter({ text: '💡 DST يتعدل تلقائياً في مصر (آخر خميس أبريل/ أكتوبر)' })
        .setTimestamp();
}

// ═══════════════════════════════════════════════════════════
//  Setup embeds
// ═══════════════════════════════════════════════════════════

function buildSetupEmbed(guildName, hadithCount) {
    return new EmbedBuilder()
        .setColor(COLORS.PRIMARY)
        .setTitle('📌 إعداد بوت الأحاديث')
        .setDescription(`مرحباً بك في **${guildName}**!\n\nاختر القناة التي تريد إرسال الأحاديث اليومية فيها:`)
        .addFields(
            {
                name: '⏰ وقت الإرسال اليومي',
                value: 'الساعة 1:00 ظهراً (بتوقيت القاهرة - مع DST تلقائي)',
                inline: true
            },
            {
                name: '📚 عدد الأحاديث',
                value: `${hadithCount.toLocaleString('ar-EG')} حديث`,
                inline: true
            },
            {
                name: '🔑 الصلاحيات المطلوبة',
                value: '`Administrator` أو `Manage Server`',
                inline: false
            }
        )
        .setFooter({ text: '⏳ لديك 60 ثانية للاختيار' })
        .setTimestamp();
}

function buildSetupSuccessEmbed(channel, user, hadithCount, schedule = null) {
    const fields = [
        { name: '📌 القناة', value: `#${channel.name}`, inline: true },
        { name: '👤 بواسطة', value: `${user.tag}`, inline: true }
    ];

    if (schedule) {
        const timeStr = `${String(schedule.hour).padStart(2, '0')}:${String(schedule.minute).padStart(2, '0')}`;
        fields.push({ name: '⏰ وقت الإعداد', value: `\`${timeStr}\` (${schedule.timezone})`, inline: true });
    } else {
        fields.push({ name: '⏰ الوقت', value: '1:00 ظهراً يومياً (مصر)', inline: true });
    }

    return new EmbedBuilder()
        .setColor(COLORS.SUCCESS)
        .setTitle('✅ تم الإعداد بنجاح!')
        .setDescription(`سيتم إرسال الأحاديث اليومية في <#${channel.id}>`)
        .addFields(fields)
        .setFooter({ text: '💡 يمكنك تعديل الوقت لاحقاً بـ /settings' })
        .setTimestamp();
}

function buildSetupExistsEmbed(existingChannelName) {
    return new EmbedBuilder()
        .setColor(COLORS.WARNING)
        .setTitle('⚙️ البوت مهيأ مسبقاً')
        .setDescription(`البوت مُعد للإرسال في <#existing>`)
        .addFields(
            { name: '📌 القناة الحالية', value: `#${existingChannelName}`, inline: true },
            { name: '🔄 لتغيير القناة', value: 'استخدم `/delete-setup` ثم `/setup`', inline: true }
        )
        .setTimestamp();
}

function buildErrorEmbed(title, description) {
    return new EmbedBuilder()
        .setColor(COLORS.ERROR)
        .setTitle(title)
        .setDescription(description)
        .setTimestamp();
}

function buildInfoEmbed(title, description, color = COLORS.INFO) {
    return new EmbedBuilder()
        .setColor(color)
        .setTitle(title)
        .setDescription(description)
        .setTimestamp();
}

// ═══════════════════════════════════════════════════════════
//  embed المساعدة
// ═══════════════════════════════════════════════════════════

function buildHelpEmbed() {
    return new EmbedBuilder()
        .setColor(COLORS.PRIMARY)
        .setTitle('🤖 بوت أحاديث صحيح البخاري')
        .setDescription('بوت يرسل حديثاً صحيحاً كل يوم من صحيح البخاري\nمع **الترجمة الإنجليزية** وفصل السند عن المتن')
        .addFields(
            {
                name: '📖 `/hadith` أو `/حديث`',
                value: 'إرسال حديث عشوائي فوري **(للجميع)**',
                inline: false
            },
            {
                name: '📊 `/stats` أو `/إحصائيات`',
                value: 'عرض إحصائيات التقدم **(للجميع)**',
                inline: false
            },
            {
                name: '🔧 `/setup` أو `/إعداد`',
                value: 'إعداد القناة للإرسال **(للمشرفين)**',
                inline: false
            },
            {
                name: '⚙️ `/settings` أو `/الإعدادات`',
                value: 'تعديل وقت/منطقة الإرسال **(للمشرفين)**',
                inline: false
            },
            {
                name: '🔄 `/reset` أو `/إعادة`',
                value: 'إعادة تعيين الدورة **(للمشرفين)**',
                inline: false
            },
            {
                name: '🗑️ `/delete-setup` أو `/حذف-الإعداد`',
                value: 'حذف إعدادات السيرفر **(للمشرفين)**',
                inline: false
            },
            {
                name: '👁️ `/preview` أو `/معاينة`',
                value: 'معاينة شكل الرسالة **(للمشرفين)**',
                inline: false
            }
        )
        .setFooter({ text: '📚 المصدر: صحيح البخاري • sunnah.com' })
        .setTimestamp();
}

module.exports = {
    buildHadithEmbed,
    buildHadithButtons,
    buildStatsEmbed,
    buildSettingsEmbed,
    buildSetupEmbed,
    buildSetupSuccessEmbed,
    buildSetupExistsEmbed,
    buildErrorEmbed,
    buildInfoEmbed,
    buildHelpEmbed,
    createProgressBar,
    truncate
};
