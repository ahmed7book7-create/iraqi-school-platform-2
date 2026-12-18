# Shared Platform Kernel (`src/server/platform`)

هذه الطبقة مخصصة للقدرات المشتركة العابرة للأقسام العشرة (بدون اعتبارها أقساماً رئيسية إضافية)، وسيُبنى كل جزء منها تدريجياً بدءاً من الدفعة 0.2:

- `database/`: اتصال PostgreSQL القياسي عبر `DATABASE_URL` ودالة `withTenantTransaction` لضبط `app.current_school_id` وإدارة هجرات SQL.
- `auth/`: المصادقة بالجلسات (`HttpOnly` Cookies) والتحقق من الصلاحيات والنطاق (RBAC + Scope).
- `audit/`: سجل التعديلات غير القابل للتعديل (`audit_logs`).
- `workflow/`: محرك سير الإجراءات (`WorkflowEngine`).
- `rules/`: محرك القواعد المؤرخة بالإصدارات (`RulesEngine`).
- `operations-center/`: مركز العمليات المدرسية (`operation_items`).
- `storage/`: محول التخزين الكائني المتوافق مع S3/MinIO.
