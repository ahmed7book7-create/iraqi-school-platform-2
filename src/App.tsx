/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

export default function App() {
  return (
    <main className="min-h-screen bg-slate-50 text-slate-900 flex items-center justify-center p-6">
      <section className="max-w-xl w-full bg-white border border-slate-200 rounded-xl p-8 shadow-sm text-right">
        <p className="text-xs font-semibold tracking-wide text-emerald-700 mb-2">
          الدفعة 0.1 — التأسيس المحلي
        </p>
        <h1 className="text-2xl font-bold text-slate-900 mb-3">
          منصة المدارس العراقية — Iraqi School Platform
        </h1>
        <p className="text-sm leading-relaxed text-slate-600">
          تم تأسيس الهيكل المعماري المبدئي وفق نمط Modular Monolith. لم يبدأ بناء الأقسام الوظيفية
          العشرة بعد، بانتظار استكمال طبقة قاعدة البيانات والهجرة في الدفعة 0.2.
        </p>
      </section>
    </main>
  );
}
