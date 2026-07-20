/**
 * ═══════════════════════════════════════════════════════════════
 *  أدوات معالجة الأحاديث - فصل السند عن المتن (v2.0)
 * ═══════════════════════════════════════════════════════════════
 *
 *  هيكل الـ JSON المتوقع:
 *  {
 *    id: number,
 *    chapterId: number,
 *    bookId: number,
 *    arabic: string,         // السند + المتن معاً
 *    english: {
 *      narrator: string,
 *      text: string
 *    }
 *  }
 *
 *  المحاولة تشمل أنماط متعددة من sunnah.com text patterns
 */

// ═══════════════════════════════════════════════════════════
//  تنظيف النص
// ═══════════════════════════════════════════════════════════

const ARABIC_TATWEEL = '\u0640';

function cleanText(text) {
    if (!text) return '';
    return text
        .replace(/\s+/g, ' ')
        .replace(/\u200b/g, '')
        .replace(new RegExp(ARABIC_TATWEEL + '\\s*', 'g'), '')
        .trim();
}

function stripQuotes(text) {
    if (!text) return '';
    return text
        .replace(/^[\u201C\u201D\u2018\u2019\u00AB\u00BB\uFD3E\uFD3F"'\u201F]+|[\u201C\u201D\u2018\u2019\u00AB\u00BB\uFD3E\uFD3F"'\u201F]+$/g, '')
        .replace(/^[\s\u200f\u200e]+|[\s\u200f\u200e]+$/g, '')
        .trim();
}

// ═══════════════════════════════════════════════════════════
//  أنماط الفصل - مُحسَّنة لتغطية 80-90% من الأحاديث
// ═══════════════════════════════════════════════════════════

/**
 * أنماط شائعة: "قَالَ رَسُولُ اللَّهِ" أو "قَالَ النَّبِيُّ"
 * أضفنا اختلافات: قَالَ، يَقُولُ، قَالَتْ (للراوي)
 */
const PROPHET_QUOTE_PATTERNS = [
    // قَالَ رَسُولُ اللَّهِ صَلَّى اللَّهُ عَلَيْهِ وَسَلَّمَ
    /قَالَ\s+(?:رَسُولُ|رَسُولَ)\s+اللَّهِ\s+صَلَّى\s+اللَّهُ\s+عَلَيْهِ\s+وَسَلَّمَ/g,
    // قَالَ رَسُولُ اللَّهِ ﷺ
    /قَالَ\s+(?:رَسُولُ|رَسُولَ)\s+اللَّهِ\s+\uFDFA/g,
    // قَالَ النَّبِيُّ صَلَّى اللَّهُ عَلَيْهِ وَسَلَّمَ
    /قَالَ\s+النَّبِيُّ\s+صَلَّى\s+اللَّهُ\s+عَلَيْهِ\s+وَسَلَّمَ/g,
    // قَالَ النَّبِيُّ ﷺ
    /قَالَ\s+النَّبِيُّ\s+\uFDFA/g,
    // قَالَ ﷺ
    /قَالَ\s+\uFDFA/g,
    // قَالَ رَسُولَ اللَّهِ (في حالة المفعول)
    /قَالَ\s+رَسُولَ\s+اللَّهِ\s+صَلَّى\s+اللَّهُ\s+عَلَيْهِ\s+وَسَلَّمَ/g,
];

/**
 * "عَنِ النَّبِيِّ" / "أَنَّ النَّبِيَّ" - يحتاج نمط
 */
const NARRATOR_PATTERNS = [
    // عَنِ النَّبِيِّ صَلَّى اللَّهُ عَلَيْهِ وَسَلَّمَ
    /(?:عَنِ|عَنْ)\s+النَّبِيِّ\s+صَلَّى\s+اللَّهُ\s+عَلَيْهِ\s+وَسَلَّمَ/g,
    // عَنِ النَّبِيِّ ﷺ
    /(?:عَنِ|عَنْ)\s+النَّبِيِّ\s+\uFDFA/g,
    // أَنَّ النَّبِيَّ / أَنَّ رَسُولَ اللَّهِ
    /أَنَّ(?:هُ)?\s+النَّبِيَّ\s+صَلَّى\s+اللَّهُ\s+عَلَيْهِ\s+وَسَلَّمَ/g,
    /أَنَّ(?:هُ)?\s+النَّبِيَّ\s+\uFDFA/g,
    /أَنَّ(?:هُ)?\s+رَسُولَ\s+اللَّهِ\s+صَلَّى\s+اللَّهُ\s+عَلَيْهِ\s+وَسَلَّمَ/g,
    /أَنَّ(?:هُ)?\s+رَسُولَ\s+اللَّهِ\s+\uFDFA/g,
    /أَنَّ(?:هُ)?\s+رَسُولَ\s+اللَّهِ/g,
];

/**
 * "قَالَ :" أو "قَالَ \"" قبل علامة اقتباس
 */
const SAID_QUOTE_PATTERN = /قَالَ\s*:?\s*["\u201C\u201D]/g;

/**
 * "سَمِعْتُ رَسُولَ اللَّهِ" - الراوي يروي مباشرة
 */
const HEARD_PROPHET_PATTERNS = [
    /سَمِعْتُ\s+رَسُولَ\s+اللَّهِ\s+صَلَّى\s+اللَّهُ\s+عَلَيْهِ\s+وَسَلَّمَ/g,
    /سَمِعْتُ\s+رَسُولَ\s+اللَّهِ\s+\uFDFA/g,
    /سَمِعْتُ\s+النَّبِيَّ\s+صَلَّى\s+اللَّهُ\s+عَلَيْهِ\s+وَسَلَّمَ/g,
    /سَمِعْتُ\s+النَّبِيَّ\s+\uFDFA/g,
];

// ═══════════════════════════════════════════════════════════
//  فصل السند عن المتن
// ═══════════════════════════════════════════════════════════

function splitArabicHadith(arabicText) {
    if (!arabicText) return { sanad: '', matn: '', separator: null };

    const text = arabicText.trim();

    // ── 1) "قَالَ رَسُولُ اللَّهِ" / "قَالَ النَّبِيُّ" ──
    for (const pattern of PROPHET_QUOTE_PATTERNS) {
        const match = pattern.exec(text);
        if (match) {
            const idx = match.index + match[0].length;
            const sanad = text.substring(0, idx).trim();
            const matn = stripQuotes(text.substring(idx));
            return { sanad: cleanText(sanad), matn: cleanText(matn), separator: 'prophet_quote' };
        }
    }

    // ── 2) "عَنِ النَّبِيِّ" + علامة اقتباس ──
    for (const pattern of NARRATOR_PATTERNS) {
        const match = pattern.exec(text);
        if (match) {
            const afterNarrator = text.substring(match.index + match[0].length);

            // ابحث عن "قَالَ" + اقتباس
            const saidQuote = /قَالَ\s*:?\s*["\u201C]/.exec(afterNarrator);
            if (saidQuote) {
                const quoteIdx = match.index + match[0].length + saidQuote.index + saidQuote[0].length;
                const sanad = text.substring(0, quoteIdx).trim();
                const matn = stripQuotes(text.substring(quoteIdx));
                return { sanad: cleanText(sanad), matn: cleanText(matn), separator: 'narrator_quote' };
            }

            // ابحث عن "قَالَ" فقط (بدون اقتباس)
            const said = /[\s,]*قَالَ\s*/.exec(afterNarrator);
            if (said) {
                const cutPoint = match.index + match[0].length + said.index + said[0].length;
                const sanad = text.substring(0, cutPoint).trim();
                const matn = stripQuotes(text.substring(cutPoint));
                return { sanad: cleanText(sanad), matn: cleanText(matn), separator: 'narrator_said' };
            }
        }
    }

    // ── 3) "قَالَ :" / "قَالَ \"" ──
    const saidQuoteMatch = SAID_QUOTE_PATTERN.exec(text);
    if (saidQuoteMatch) {
        const idx = saidQuoteMatch.index + saidQuoteMatch[0].length;
        const sanad = text.substring(0, idx).trim();
        const matn = stripQuotes(text.substring(idx));
        return { sanad: cleanText(sanad), matn: cleanText(matn), separator: 'said_quote' };
    }

    // ── 4) "سَمِعْتُ رَسُولَ اللَّهِ" + "يَقُولُ" (الراوي يروي مباشرة) ──
    for (const pattern of HEARD_PROPHET_PATTERNS) {
        const match = pattern.exec(text);
        if (match) {
            const afterHeard = text.substring(match.index + match[0].length);
            // ابحث عن "يَقُولُ" أو "يَقُولَ" أو "قَالَ"
            const saysRegex = /[\s,]*ي?قُولَ?\s*/;
            const says = saysRegex.exec(afterHeard);
            if (says) {
                const cutPoint = match.index + match[0].length + says.index + says[0].length;
                const sanad = text.substring(0, cutPoint).trim();
                const matn = stripQuotes(text.substring(cutPoint));
                return { sanad: cleanText(sanad), matn: cleanText(matn), separator: 'heard_prophet' };
            }
            // إذا لم يوجد "يَقُولُ"، السند هو حتى نهاية الجملة
            const sanad = text.substring(0, match.index + match[0].length).trim();
            const matn = stripQuotes(text.substring(match.index + match[0].length));
            return { sanad: cleanText(sanad), matn: cleanText(matn), separator: 'heard_prophet_no_says' };
        }
    }

    // ── 5) "قَالَ" من الراوي (مثل: "فَقَالَ لَهُ" أو "قَالَ سَمِعْتُ") ──
    //    نبحث عن آخر "قَالَ" قبل المحتوى الفعلي
    const allSaidMatches = [...text.matchAll(/[\s\u060C،]\s*قَالَ\s+/g)];
    if (allSaidMatches.length > 0) {
        // خذ آخر "قَالَ"
        const lastSaid = allSaidMatches[allSaidMatches.length - 1];
        const idx = lastSaid.index + lastSaid[0].length;
        // تأكد أن ما بعد "قَالَ" ليس "حَدَّثَنَا" أو "أَخْبَرَنَا" (يعني السند مازال مستمر)
        const after = text.substring(idx);
        if (!/^(?:حَدَّثَنَا|أَخْبَرَنَا|حَدَّثَنِي|أَخْبَرَنِي)/.test(after)) {
            const sanad = text.substring(0, idx).trim();
            const matn = stripQuotes(text.substring(idx));
            return { sanad: cleanText(sanad), matn: cleanText(matn), separator: 'narrator_said' };
        }
    }

    // ── 6) علامات اقتباس تقليدية (آخر محاولة) ──
    const firstQuote = text.search(/["\u201C]/);
    const lastQuote = text.lastIndexOf('"');
    if (firstQuote !== -1 && lastQuote > firstQuote) {
        const sanad = text.substring(0, firstQuote).trim();
        const matn = stripQuotes(text.substring(firstQuote, lastQuote + 1));
        return { sanad: cleanText(sanad), matn: cleanText(matn), separator: 'quotes' };
    }

    // ── Fallback: نُرجع النص كاملاً كمتن ──
    return { sanad: '', matn: cleanText(text), separator: null };
}

// ═══════════════════════════════════════════════════════════
//  استخراج اسم الراوي
// ═══════════════════════════════════════════════════════════

function extractNarratorName(englishNarrator) {
    if (!englishNarrator) return null;

    let name = englishNarrator
        .replace(/^Narrated\s+/i, '')
        .replace(/:\s*$/, '')
        .replace(/\s+reporting\s+the\s+speech\s+of\s+the\s+Prophet:?$/i, '')
        .replace(/\s+\([^)]*\)\s*$/, '')
        .trim();

    return name || null;
}

// ═══════════════════════════════════════════════════════════
//  تطبيع الحديث
// ═══════════════════════════════════════════════════════════

function normalizeHadith(hadith) {
    if (!hadith || hadith.id == null) return null;

    const arabicText = hadith.arabic || '';
    const { sanad, matn, separator } = splitArabicHadith(arabicText);

    const finalSanad = sanad || cleanText(arabicText);
    const finalMatn = matn || cleanText(arabicText);

    return {
        id: hadith.id,
        idInBook: hadith.idInBook || hadith.id,
        chapterId: hadith.chapterId,
        bookId: hadith.bookId,
        sanad: finalSanad,
        matn: finalMatn,
        separator,
        arabicRaw: arabicText,
        narratorArabic: extractNarratorName(hadith.english?.narrator) || null,
        englishNarrator: hadith.english?.narrator || null,
        englishText: cleanText(hadith.english?.text) || null,
        raw: hadith
    };
}

module.exports = {
    cleanText,
    stripQuotes,
    splitArabicHadith,
    extractNarratorName,
    normalizeHadith
};
