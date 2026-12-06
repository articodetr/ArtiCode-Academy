// Arabic texts of one class's own page (CH-0374): part of the `ar` object, assembled in ../ar.ts.
// Plain, short words: many teachers are not used to websites.

export const classPage = {
  back: 'رجوع إلى الفصول',
  loadError: 'تعذّر التحميل. اضغط «تحديث» للمحاولة مرة أخرى.',
  forClass: 'سيُضاف إلى الفصل: {{name}}',
  tabs: {
    lessons: 'الحصص',
    assignments: 'الواجبات',
    exams: 'الاختبارات',
  },
  lessons: {
    title: 'حصص هذا الفصل',
    empty: 'لا حصص في هذا الفصل بعد.',
    emptyManage: 'لا حصص في هذا الفصل بعد. أضف أول حصة بموعدها، ثم سجّل حضورها.',
    addFirst: 'إضافة أول حصة',
    // J-F75: the three buttons of a lesson card.
    edit: 'تعديل',
    delete: 'حذف',
    addExam: 'إضافة اختبار',
    editCancelled: 'لا تُعدَّل حصة ملغاة. افتح الحصة واختر «استعادة» أولاً.',
    deleteCompleted: 'لا تُحذف حصة مكتملة.',
    deleteCancelled: 'لا تُحذف حصة ملغاة.',
    deleteHasAttendance: 'سُجّل حضور هذه الحصة فلا تُحذف. يمكنك إلغاؤها من نافذة الحصة.',
    deleteConfirmTitle: 'حذف الحصة «{{title}}»؟',
    deleteConfirmContent: 'ستُحذف هذه الحصة من الفصل نهائياً، ولا يمكن التراجع عن ذلك.',
  },
  assignments: {
    title: 'واجبات هذا الفصل',
    empty: 'لا واجبات في هذا الفصل بعد.',
    emptyManage: 'لا واجبات في هذا الفصل بعد. اضغط «إضافة واجب» لإضافة أول واجب.',
    due: 'التسليم:',
    submitted: 'سلّم:',
  },
  exams: {
    title: 'اختبارات هذا الفصل',
    empty: 'لا اختبارات في هذا الفصل بعد.',
    emptyManage: 'لا اختبارات في هذا الفصل بعد. أضف أول اختبار، ثم سجّل نتائجه وانشرها للطلاب.',
    addFirst: 'إضافة أول اختبار',
    results: 'النتائج:',
  },
}
