# دليل تشغيل بيئة التطوير المحلية (الدفعة 0.1)

هذا الدليل يوضح كيفية تشغيل **PostgreSQL 16.8** و**MinIO** والتطبيق محلياً عبر Docker، والتحقق من جاهزية البيئة قبل الانتقال إلى الدفعة 0.2.

---

## 1. المتطلبات المسبقة على جهازك المحلي

- **Node.js 22+** و **npm 10+**
- **Docker** و **Docker Compose v2** (`docker compose version`)

---

## 2. إعداد ملف البيئة المحلي (`.env`)

1. انسخ قالب البيئة إلى ملف محلي:
   ```bash
   cp .env.example .env
   ```
2. افتح `.env` واستبدل جميع القيم التي تبدأ بـ `CHANGE_ME_...` بكلمات مرور محلية خاصة بك:
   - `POSTGRES_MIGRATOR_PASSWORD`: كلمة مرور حساب التهيئة والهجرات (`isp_migrator`).
   - `MIGRATION_DATABASE_URL`: طابق كلمة المرور مع `POSTGRES_MIGRATOR_PASSWORD` (تجنب الرموز الخاصة غير المرمّزة URL-encoded مثل `@` و`:` و`/` و`#` داخل كلمة المرور).
   - `MINIO_ROOT_USER` و`MINIO_ROOT_PASSWORD`: حساب إدارة MinIO الجذري (يستخدمه الخادم وتهيئة الحاوية فقط).
   - `S3_ACCESS_KEY_ID` و`S3_SECRET_ACCESS_KEY`: حساب تطبيق مقيد بصلاحية القراءة/الكتابة على `S3_BUCKET` فقط.
   - `SESSION_SECRET`: نص عشوائي لا يقل عن 32 محرفاً.

> **تنبيه أمني ومعماري:**
>
> - حساب `isp_migrator` مخصص لتهيئة قاعدة التطوير والهجرات في الدفعة 0.2 (`app_migrator`) فقط، ولن يُستخدم كحساب تشغيل للتطبيق (`app_runtime`).
> - عند تشغيل `npm run dev` على جهازك مباشرة تكون العناوين `localhost:5432` و`http://localhost:9000`؛ أما عند تشغيل خدمة `app` داخل Docker فتكون العناوين الداخلية `postgres:5432` و`http://minio:9000`.
> - ملف `.env` مُدرج في `.gitignore` ولا يجوز رفعه إلى GitHub أبداً.

---

## 3. تشغيل الخدمات الداعمة (PostgreSQL + MinIO)

لتشغيل قاعدة البيانات وتخزين الملفات في الخلفية:

```bash
docker compose up -d postgres minio minio-init
```

للتحقق من حالة الحاويات وصحتها:

```bash
docker compose ps
```

يجب أن تظهر حالتا `isp-postgres` و`isp-minio` كـ `healthy`، وأن ينتهي `isp-minio-init` بنجاح (`Exited (0)`) بعد إنشاء Bucket باسم `isp-documents` وإنشاء مستخدم التطبيق المقيد.

للتحقق من جاهزية PostgreSQL مباشرة:

```bash
docker compose exec postgres pg_isready -U isp_migrator -d iraqi_school_platform
```

للتحقق من قابلية إعادة تشغيل `minio-init` (بإجبار إعادة التشغيل وفحص السجلات وحالة الخروج `Exited (0)`) ومن صلاحيات مستخدم S3 المقيد (`isp_app_storage`) داخل `isp-documents` ومنعه من الإدارة أو الوصول إلى Bucket آخر:

```bash
docker compose up --force-recreate --no-deps minio-init
docker compose ps -a minio-init
docker compose logs minio-init
npm run verify:minio
```

> **ملاحظة حول بيانات اعتماد S3 الموجودة مسبقاً:** وجود المستخدم مسبقاً في MinIO لا يضمن تطابق كلمة سره مع قيمة `S3_SECRET_ACCESS_KEY` في `.env`؛ لذلك لا يقوم `minio-init` بتغيير كلمة المرور تلقائياً، وإذا تعذرت مصادقة بيانات الاعتماد يتوقف `minio-init` برسالة خطأ واضحة حتى تتم مطابقة `.env` أو إعادة إنشاء المستخدم يدوياً.

---

## 4. تشغيل التطبيق وفحص الجودة محلياً

1. تثبيت الاعتماديات (مع `package-lock.json`):
   ```bash
   npm ci
   ```
2. تشغيل خادم التطوير (Express + Vite على المنفذ 3000):
   ```bash
   npm run dev
   ```
3. التحقق من نقاط الفحص الصحية (التمييز بين صحة العملية وجاهزية الخدمات التابعة):
   ```bash
   # صحة عملية الخادم (يجب أن تعيد 200 OK)
   curl -i http://localhost:3000/api/health/live

   # جاهزية الخدمات التابعة والصحة الشاملة (تعيد 503 not_ready في الدفعة 0.1 لغياب DATABASE_URL ومجسات الاتصال التشغيلية)
   curl -i http://localhost:3000/api/health/ready
   curl -i http://localhost:3000/api/health
   ```
4. تشغيل الفحوصات والاختبارات والبناء (عميل + خادم):
   ```bash
   npm run typecheck
   npm run lint
   npm run format:check
   npm test
   npm run build
   ```

---

## 5. تشغيل كامل الحزمة داخل Docker (اختياري)

لبناء وتشغيل التطبيق المبني (`dist/` + `dist-server/server.mjs`) مع PostgreSQL وMinIO كحاويات متكاملة:

```bash
docker compose --profile app up --build -d
```

وتُشغَّل صورة الإنتاج الناتجة عبر `node dist-server/server.mjs` باستخدام اعتماديات الإنتاج فقط (`npm ci --omit=dev`).

---

## 6. إيقاف البيئة وتنظيفها

- إيقاف الحاويات مع الحفاظ على البيانات المخزنة في Volumes:
  ```bash
  docker compose --profile app down
  ```
- إيقاف الحاويات مع **حذف** بيانات التطوير المحلية بالكامل (PostgreSQL + MinIO Volumes):
  ```bash
  docker compose --profile app down -v
  ```
