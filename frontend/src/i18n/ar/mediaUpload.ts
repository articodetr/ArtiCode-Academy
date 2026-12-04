// TSK-092: uploading a lesson file (a picture, a PDF or an audio file) from the device instead of pasting a link.
export const mediaUpload = {
  button: 'رفع من الجهاز',
  replace: 'رفع ملف آخر',
  uploading: 'جارٍ الرفع… {{percent}}٪',
  cancel: 'إلغاء الرفع',
  done: 'رُفع الملف «{{name}}»',
  hint: {
    audio: 'أو ارفع ملفاً صوتياً من جهازك (mp3 أو m4a أو ogg أو wav، حتى {{max}} م.ب). تُقرأ مدته تلقائياً.',
    pdf: 'أو ارفع ملف PDF من جهازك (حتى {{max}} م.ب).',
    image: 'أو ارفع صورة من جهازك (png أو jpg أو webp، حتى {{max}} م.ب).',
    file: 'أو ارفع ملفاً من جهازك: PDF أو صورة أو ملف صوتي (حتى {{max}} م.ب).',
    cover: 'أو ارفع صورة الغلاف من جهازك (png أو jpg أو webp، حتى {{max}} م.ب).',
  },
  errors: {
    type: 'هذا النوع من الملفات لا يُرفع هنا. الفيديو يبقى رابطاً من YouTube أو Vimeo.',
    size: 'الملف أكبر من الحد المسموح ({{max}} م.ب).',
    empty: 'الملف فارغ.',
    invalid: 'الملف تالف أو ليس من النوع الذي يدّعيه.',
    dimensions: 'أبعاد الصورة كبيرة جداً (حتى 8000 بكسل للضلع).',
    quota: 'امتلأت المساحة المخصّصة لملفات الأكاديمية. احذف ملفات قديمة أو استخدم روابط.',
    forbidden: 'لا تملك صلاحية تعديل دروس هذه الدورة.',
    notFound: 'لم تعد هذه الدورة موجودة.',
    unavailable: 'تعذّر حفظ الملف الآن. حاول مرة أخرى بعد قليل.',
    network: 'انقطع الاتصال أثناء الرفع. حاول مرة أخرى.',
    generic: 'تعذّر رفع الملف.',
  },
}
