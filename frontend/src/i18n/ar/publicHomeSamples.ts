// TSK-100: the samples of the public home page (publicHome/homeSamples.ts) — labelled as samples wherever they show.
// Written so that no sentence claims a fact about the academy: what the platform does is true, the rest is an example.
// TSK-112: the sample school classes gave way to sample diplomas («الفصول» → «الدبلومات», the manager's request); they
// show only while the academy has published no diploma of its own.
export const publicHomeSamples = {
  badge: 'نموذج تجريبي',
  close: 'إغلاق',
  diplomas: {
    title: 'الدبلومات',
    subtitle: 'كل دبلوم مسار من عدة دورات يُدرَّس في دفعات، بسعر واحد وشهادة دبلوم في آخره.',
    details: 'تفاصيل الدبلوم',
    note: 'هذا الدبلوم نموذج يوضّح شكل الصفحة، وليس دبلومًا تقدّمه الأكاديمية.',
    field: 'المجال',
    duration: 'المدة',
    courseCount: 'عدد الدورات',
    // Plurals (CH-0297): 1 `_one`, 2 `_two`, 3..10 `_few`, 11..99 `_many`, 100.. `_other`; the plain key serves 0.
    courseCountValue: 'لا دورات',
    courseCountValue_one: 'دورة واحدة',
    courseCountValue_two: 'دورتان',
    courseCountValue_few: '{{count}} دورات',
    courseCountValue_many: '{{count}} دورة',
    courseCountValue_other: '{{count}} دورة',
    seats: 'طلاب الدفعة',
    seatsValue: 'حتى {{count}} طالبًا',
    courses: 'دورات الدبلوم',
    items: {
      arabic: { title: 'دبلوم اللغة العربية', field: 'اللغات', summary: 'النحو والصرف والبلاغة، مع تدريب على الكتابة السليمة والإلقاء.', duration: 'ستة أشهر' },
      teaching: { title: 'دبلوم إعداد المعلّمين', field: 'التربية والتعليم', summary: 'طرق التدريس وإدارة الصف وبناء الاختبارات، مع تطبيق عملي.', duration: 'ثمانية أشهر' },
      sciences: { title: 'دبلوم العلوم التطبيقية', field: 'العلوم', summary: 'الأحياء والكيمياء والفيزياء بالتجربة، ومهارات العمل في المختبر.', duration: 'تسعة أشهر' },
      islamic: { title: 'دبلوم الدراسات الإسلامية', field: 'العلوم الشرعية', summary: 'القرآن الكريم وعلومه، والحديث والفقه والسيرة النبوية.', duration: 'سنة دراسية' },
    },
    courseNames: {
      grammar: 'النحو',
      morphology: 'الصرف',
      rhetoric: 'البلاغة',
      writing: 'الكتابة والتعبير',
      methods: 'طرق التدريس',
      classroom: 'إدارة الصف',
      assessment: 'القياس والتقويم',
      edtech: 'تقنيات التعليم',
      practicum: 'التطبيق العملي',
      biology: 'الأحياء',
      chemistry: 'الكيمياء',
      physics: 'الفيزياء',
      lab: 'مهارات المختبر',
      quran: 'القرآن الكريم وعلومه',
      tajweed: 'التجويد',
      hadith: 'الحديث الشريف',
      fiqh: 'الفقه',
      seerah: 'السيرة النبوية',
    },
  },
  news: {
    title: 'آخر الأخبار',
    subtitle: 'إعلانات الأكاديمية ومواعيدها.',
    read: 'اقرأ الخبر',
    note: 'هذا الخبر نموذج يوضّح شكل الصفحة، وليس خبرًا صادرًا عن الأكاديمية.',
    items: {
      registration: {
        category: 'إعلان',
        title: 'فتح باب التسجيل في دورات الفصل الجديد',
        summary: 'يختار الطالب دورته من صفحة الدورات، ويلتحق بالفصل المناسب لوقته من حسابه مباشرة.',
        body: 'تعرض صفحة الدورات كل دورة منشورة مع محتواها ومدتها ورسومها والفصول المتاحة لها. بعد إنشاء الحساب يختار الطالب الفصل المناسب لوقته: الدورات المجانية تبدأ فورًا، والمدفوعة بعد السداد وموافقة الأكاديمية. وبعدها تظهر الدورة في «دوراتي» بدروسها وواجباتها واختباراتها.',
      },
      parents: {
        category: 'فعالية',
        title: 'لقاء تعريفي لأولياء الأمور',
        summary: 'شرح عملي لمتابعة حضور الأبناء ودروسهم ونتائجهم من حساب ولي الأمر.',
        body: 'يتناول اللقاء طريقة ربط حساب ولي الأمر بأبنائه، وقراءة سجل الحضور والواجبات والنتائج، وتفعيل الإشعارات التي تصل عند الغياب أو صدور نتيجة أو شهادة. ويُخصَّص الجزء الأخير للأسئلة.',
      },
      certificates: {
        category: 'شهادات',
        title: 'رمز تحقّق على كل شهادة إتمام',
        summary: 'يمكن لأي جهة التأكد من صحة الشهادة بإدخال رمزها في صفحة التحقق.',
        body: 'تحمل كل شهادة تصدرها الأكاديمية رقمًا تسلسليًا ورمز تحقّق. يكفي إدخال الرمز في صفحة «التحقق من شهادة» لمعرفة اسم صاحبها والدورة وتاريخ الإصدار وحالة الشهادة، دون تسجيل دخول.',
      },
    },
  },
}
