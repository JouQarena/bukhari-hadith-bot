# بوت أحاديث صحيح البخاري v3.0 📖

بوت Discord يرسل حديثاً صحيحاً كل يوم من **صحيح البخاري** مع فصل السند عن المتن والترجمة الإنجليزية.

## ✨ المميزات الجديدة في v3

- ✅ **Slash Commands** - أوامر `/` الحديثة بدلاً من `!`
- ✅ **نفس الحديث لكل السيرفرات** - حديث موحد يوم 1
- ✅ **DST تلقائي لمصر** - يتبدّل بين الصيفي/الشتوي تلقائياً
- ✅ **تعديل التوقيت بدون restart** - عبر `/settings`
- ✅ **معاينة الرسالة** - عبر `/preview`
- ✅ **فصل السند عن المتن** (محسَّن - دقة 80-90%)

## 📁 هيكل المشروع

```
bot-final/
├── index.js              # الملف الرئيسي
├── config.js             # الثوابت
├── database.js           # DB + كاش + إعدادات
├── hadith-utils.js       # فصل السند عن المتن v2
├── schedule.js           # جدولة مع DST
├── commands.js           # معالج Slash Commands
├── embeds.js             # بناء الرسائل
├── register-commands.js  # تسجيل الأوامر مع Discord
├── data/bukhari.json     # ملف الأحاديث
└── hadiths.db            # قاعدة بيانات SQLite
```

## 🚀 التثبيت المحلي

```bash
# 1. تثبيت المكتبات
npm install

# 2. إعداد البيئة
cp .env.example .env
# املأ DISCORD_BOT_TOKEN و CLIENT_ID

# 3. ضع ملف الأحاديث
mkdir -p data
# حمّل bukhari.json من https://github.com/AhmedBaset/hadith-json
# وضعه في data/

# 4. تسجيل Slash Commands (مرة واحدة)
node register-commands.js

# 5. تشغيل البوت
npm start
```

## 📦 النشر على Katabump

### الخطوات:

1. **ادفع المشروع إلى GitHub** (بدون `node_modules` و `.env` و `hadiths.db`)

2. **في Katabump:**
   - أنشئ تطبيق جديد (Node.js)
   - اربطه بالـ repo
   - في **Environment Variables** أضف:
     ```
     DISCORD_BOT_TOKEN=...
     CLIENT_ID=...
     TIMEZONE=Africa/Cairo
     DAILY_HOUR=13
     DAILY_MINUTE=0
     ```

3. **Build Command:** `npm install`
   **Start Command:** `npm start`

4. **أول تشغيل فقط:** شغّل `node register-commands.js` لتسجيل Slash Commands
   - يمكنك تشغيله عبر Katabump Console أو قبل الرفع

5. **ملاحظة:** Katabump يستخدم ephemeral filesystem، لذا قاعدة البيانات `hadiths.db` ستفقد عند كل restart.
   - **الحل:** إما استخدم Katabump Volume (لو متاح) أو PostgreSQL.
   - البديل: استخدم `katabump.com` مع Volume mount على `./data/`

## 🎮 الأوامر

| الأمر | الوصف | الصلاحية |
|---|---|---|
| `/hadith` | حديث عشوائي فوري | للجميع |
| `/stats` | إحصائيات التقدم | للجميع |
| `/setup` | إعداد القناة | مشرفين |
| `/settings` | تعديل التوقيت والمنطقة | مشرفين |
| `/reset` | إعادة الدورة | مشرفين |
| `/delete-setup` | حذف إعداد السيرفر | مشرفين |
| `/preview` | معاينة شكل الرسالة | مشرفين |
| `/help` | المساعدة | للجميع |

## ⚙️ تعديل التوقيت

### عبر الأوامر (بدون restart):
```
/settings time:14:30 timezone:Africa/Cairo
/settings time:21:00
/settings timezone:Asia/Riyadh
```

### DST تلقائي:
- **الشتوي** (UTC+2): من آخر خميس أكتوبر إلى آخر خميس أبريل
- **الصيفي** (UTC+3): من آخر خميس أبريل إلى آخر خميس أكتوبر
- يتبدّل تلقائياً بدون تدخل منك

## 🛠️ التقنيات

- **discord.js v14** - Discord API + Slash Commands
- **sqlite3** - قاعدة بيانات محلية
- **node-cron** - جدولة مع timezone
- **dotenv** - متغيرات بيئية

## 📚 المصدر

البيانات من [AhmedBaset/hadith-json](https://github.com/AhmedBaset/hadith-json) والمصدر الأصلي [sunnah.com](https://sunnah.com/).

جزى الله خيراً كل من ساهم 🤲
