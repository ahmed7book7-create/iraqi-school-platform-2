export const CORE_MODULES = [
  { id: 'school-management', order: 1, titleAr: 'إدارة المدرسة', titleEn: 'School Management' },
  { id: 'student-management', order: 2, titleAr: 'إدارة الطلاب', titleEn: 'Student Management' },
  { id: 'teacher-management', order: 3, titleAr: 'إدارة المعلمين', titleEn: 'Teacher Management' },
  { id: 'attendance', order: 4, titleAr: 'الحضور والغياب', titleEn: 'Attendance & Absence' },
  {
    id: 'grades-exams',
    order: 5,
    titleAr: 'الدرجات والامتحانات',
    titleEn: 'Grades & Examinations',
  },
  { id: 'calendar-tasks', order: 6, titleAr: 'التقويم والمهام', titleEn: 'Calendar & Tasks' },
  {
    id: 'financial-management',
    order: 7,
    titleAr: 'الإدارة المالية',
    titleEn: 'Financial Management',
  },
  { id: 'educational-tools', order: 8, titleAr: 'الأدوات التعليمية', titleEn: 'Educational Tools' },
  {
    id: 'digital-office',
    order: 9,
    titleAr: 'مكتب المدرسة الرقمي',
    titleEn: 'Digital School Office',
  },
  {
    id: 'analytics-quality',
    order: 10,
    titleAr: 'التحليلات وجودة البيانات',
    titleEn: 'Analytics & Data Quality',
  },
] as const;

export type CoreModuleId = (typeof CORE_MODULES)[number]['id'];
