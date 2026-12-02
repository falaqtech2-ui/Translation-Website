# دليل تركيب TranslatAR Studio داخل مدونتك الحالية على بلوجر (بدون خادم خلفي)

تم تجهيز التطبيق ليعمل **بشكل مستقل 100% داخل المتصفح** (Client-Side Only) داخل **صفحة ثابتة (Static Page)** في نفس مدونتك على بلوجر، دون تعديل قالب مدونتك الأصلي أو التأثير على مقالاتك.

---

## الخطوة 1: تجهيز ملفي التشغيل
عند تشغيل الأمر التالي (تم تشغيله وتجهيزه مسبقاً في مجلد `blogger-dist/`):
```bash
npm run build:blogger
```
سينتج لك ملفان مضغوطان داخل مجلد `blogger-dist/`:
1. `translatar-blogger.min.js`
2. `translatar-blogger.min.css`

---

## الخطوة 2: رفع الملفين مجاناً على GitHub
1. ارفع المشروع (بما فيه مجلد `blogger-dist/`) إلى مستودعك العام على GitHub (`falaqtech2-ui/Translation-Website` — فرع `main`).
2. سيقوم كود الصفحة الثابتة تلقائياً بقراءة أحدث رقم تحديث (`Commit SHA`) من فرع `main` وتحميل النسخة الأحدث مباشرة عبر `jsDelivr` دون الانتظار لانتهاء الكاش:
   - CSS: `https://cdn.jsdelivr.net/gh/falaqtech2-ui/Translation-Website@<COMMIT_SHA>/blogger-dist/translatar-blogger.min.css`
   - JS: `https://cdn.jsdelivr.net/gh/falaqtech2-ui/Translation-Website@<COMMIT_SHA>/blogger-dist/translatar-blogger.min.js`

---

## الخطوة 3: تحديث كود الصفحة الثابتة على بلوجر
1. افتح لوحة تحكم **بلوجر (Blogger)** لمدونتك، وافتح صفحة الأداة بوضع **عرض HTML (HTML View)**.
2. استبدل كامل كود الصفحة بمحتوى الملف `blogger/blogger-page-embed.html`.
3. اضغط **تحديث / نشر (Update / Publish)** — بعد هذه الخطوة لن تحتاج لتعديل كود بلوجر مرة أخرى عند كل تحديث على GitHub.

---

## الخطوة 4: تفعيل التعليقات وتسجيل الدخول (Firebase)
لكي تعمل التعليقات والمزامنة السحابية ولوحة المالك (`#/admin`) على نطاق مدونتك:
1. افتح [Firebase Console](https://console.firebase.google.com/) لمشروعك.
2. اذهب إلى **Authentication** ← **Settings** ← **Authorized domains**.
3. اضغط **Add domain** وأضف نطاق مدونتك (مثلاً `www.aqlantech.com`).

---

## ملاحظات مهمة عن وضع بلوجر المستقل
- **دعم جميع صيغ مفاتيح Gemini:** يدعم الاستوديو تلقائياً كلاً من المفاتيح الجديدة التي تبدأ بـ **`AQ.`** (عبر Google AI Studio وVertex AI Express) والمفاتيح التقليدية التي تبدأ بـ **`AIza...`**، وتُحفظ المفاتيح محلياً في متصفح الزائر فقط.
- **لوحة المالك:** للوصول إلى لوحة المالك من داخل صفحة بلوجر، أضف `#/admin` في نهاية رابط الصفحة.
- **الفيديوهات المحلية:** يفضّل استخدام صيغ MP4 أو WebM أو MP3/WAV المدعومة مباشرة في المتصفح (بأحجام تناسب ذاكرة المتصفح).
