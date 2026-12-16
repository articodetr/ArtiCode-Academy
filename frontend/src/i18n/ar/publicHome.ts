// PORTAL-04 (#208): the academy's public home page (/home). Generic words around the academy's own name (API-205) — no
// figure, testimonial, partner or contact detail the server does not send, and no claim the product does not keep: every
// line describes what the platform does today. No accreditation, «most popular» or «100%» wording. No self-registration
// exists yet, so no «أنشئ حسابًا».
export const publicHome = {
  // The page's <meta name="description"> (PublicTitle): the academy's own line, never the product's.
  meta: {
    descriptionNamed: '{{name}} — برامج تعليمية منظّمة في وحدات ودروس، تتابعها خطوة بخطوة وترى تقدّمك فيها في «دوراتي».',
    description: 'برامج تعليمية منظّمة في وحدات ودروس، تتابعها خطوة بخطوة وترى تقدّمك فيها في «دوراتي».',
  },
  hero: {
    welcomeNamed: 'مرحبًا بك في {{name}}',
    welcome: 'مرحبًا بك',
    title: 'طوّر مستقبلك عبر التعلّم الاحترافي',
    subtitle: 'برامج تعليمية منظّمة في وحدات ودروس، تتابعها خطوة بخطوة وترى تقدّمك فيها في «دوراتي».',
    browse: 'استعرض البرامج',
    signIn: 'تسجيل الدخول',
    accountsNote: 'سجّل الدخول بحسابك للاشتراك في الدورات والبدء بالتعلّم.',
    mySchool: 'دوراتي',
    dashboard: 'لوحة التحكم',
  },
  programs: {
    title: 'استكشف برامجنا التعليمية',
    subtitle: 'من برامج الأكاديمية المنشورة: محتواها ومدتها ورسومها.',
    // Replaces the subtitle when none of the cards shown takes a learner now.
    noneJoinable: 'لا يقبل أيٌّ من هذه البرامج اشتراكًا جديدًا الآن، ويمكنك الاطلاع على محتواها ومدتها ورسومها.',
    all: 'كل البرامج',
    emptyTitle: 'لا توجد برامج بعد',
    empty: 'لا توجد برامج منشورة بعد.',
    loadError: 'تعذّر تحميل البرامج.',
    retry: 'إعادة المحاولة',
    closedVisitor: {
      title: 'البرامج متاحة لأصحاب الحسابات',
      text: 'لا تعرض الأكاديمية برامجها للزوار. سجّل الدخول بحسابك لتتصفّحها.',
    },
    closedLearner: {
      title: 'تصفّح الدورات من حسابك',
      text: 'الأكاديمية لا تعرض برامجها للزوار، وتجد دوراتها المتاحة لك في صفحة الدورات.',
      action: 'صفحة الدورات',
    },
    closedStaff: {
      title: 'التصفح العام مغلق',
      text: 'لا يرى الزوار برامج الأكاديمية لأن تصفّح الدورات للزوار غير مفعّل في الإعدادات.',
      action: 'الإعدادات',
    },
  },
  about: {
    title: 'نُمكّن المتعلّمين أينما كانوا',
    text: 'هكذا تبدو الدراسة هنا: محتوى مرتّب، ومعلّمون يتابعون عملك، وأهل على اطّلاع.',
    action: 'تعرّف على البرامج',
    // The three large pictures under the heading; the homepage images settings name them in the same words.
    panels: {
      content: { title: 'دروس مرتّبة بوسائط متعددة', text: 'وحدات ودروس بترتيب واضح: فيديو وصوت ونصوص وملفات، وتقدّمك فيها محفوظ في «دوراتي».' },
      class: { title: 'فصل ومعلّمون يتابعونك', text: 'حصص مع فصلك، وواجبات يصحّحها معلّموك بملاحظات على عملك، واختبارات تجد نتائجها في حسابك.' },
      followUp: { title: 'متابعة من البيت', text: 'إشعارات بالدروس والواجبات والنتائج، وحساب لولي الأمر يتابع منه دروس أبنائه ونتائجهم.' },
    },
  },
  steps: {
    title: 'كيف تبدأ الدراسة؟',
    subtitle: 'ثلاث خطوات من اختيار البرنامج إلى متابعة دروسك.',
    choose: {
      title: 'اختر برنامجك',
      text: 'تصفّح البرامج واقرأ نبذة كل برنامج ومحتواه ورسومه.',
    },
    signIn: {
      title: 'ادخل بحسابك',
      text: 'سجّل الدخول بحسابك لتشترك في البرنامج وتبدأ التعلّم.',
    },
    learn: {
      title: 'التحق وابدأ التعلّم',
      text: 'التحق بفصل — فورًا في البرامج المجانية، وبعد الدفع وموافقة الأكاديمية في المدفوعة — ثم تابع دروسك في «دوراتي».',
    },
  },
  stats: {
    title: 'الأكاديمية بالأرقام',
    programs: 'البرامج المنشورة',
    lessons: 'الدروس المنشورة',
    hours: 'ساعات الدراسة',
    openClasses: 'الفصول المفتوحة الآن',
  },
  certificate: {
    title: 'أثبت إنجازك بشهادة قابلة للتحقق',
    text: 'عند إتمام برنامجك بنجاح تُصدر لك الأكاديمية شهادة يمكن لأي جهة التأكد من صحتها.',
    points: {
      completion: 'تُصدر عند إتمام الفصل بدرجة ناجحة',
      serial: 'رقم تسلسلي ورمز تحقّق لكل شهادة',
      verify: 'صفحة تحقّق عامة بلا تسجيل دخول',
      print: 'جاهزة للطباعة من حسابك',
    },
    action: 'تحقّق من شهادة',
    sample: 'نموذج توضيحي',
    sampleTitle: 'شهادة إتمام',
  },
  testimonials: {
    title: 'ماذا يقول طلابنا',
  },
  articles: {
    title: 'أحدث المقالات',
    readMore: 'اقرأ المزيد',
  },
  cta: {
    visitorTitle: 'جاهز لتطوير مهاراتك؟',
    visitorText: 'اختر البرنامج الذي يناسبك، ثم ادخل بحسابك لتلتحق به.',
  },
}
