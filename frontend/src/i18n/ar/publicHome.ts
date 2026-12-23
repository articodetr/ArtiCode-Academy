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
    // The last words of a title, as they stand in it: the opening draws them in the identity's red (TSK-105).
    titleAccent: 'التعلّم الاحترافي',
    subtitle: 'برامج تعليمية منظّمة في وحدات ودروس، تتابعها خطوة بخطوة وترى تقدّمك فيها في «دوراتي».',
    browse: 'استعرض البرامج',
    signIn: 'تسجيل الدخول',
    mySchool: 'دوراتي',
    dashboard: 'لوحة التحكم',
    // The two notes that float over the pictures (TSK-105): what «لماذا …؟» and the certificate say further down.
    notes: {
      teachers: 'معلّمون يتابعونك',
      certificate: 'شهادات قابلة للتحقق',
    },
    // The slides after the welcome (TSK-100); the homepage images settings name them in the same words.
    slides: {
      content: { eyebrow: 'محتوى الدورات', title: 'دروس مرتّبة بوسائط متعددة', accent: 'بوسائط متعددة', text: 'وحدات ودروس بترتيب واضح: فيديو وصوت ونصوص وملفات، وتقدّمك فيها محفوظ في «دوراتي».' },
      class: { eyebrow: 'التعلّم مع معلّم', title: 'فصل ومعلّمون يتابعونك', accent: 'يتابعونك', text: 'حصص مع فصلك، وواجبات يصحّحها معلّموك بملاحظات على عملك، واختبارات تجد نتائجها في حسابك.' },
      followUp: { eyebrow: 'لأولياء الأمور', title: 'متابعة من البيت', accent: 'من البيت', text: 'إشعارات بالدروس والواجبات والنتائج، وحساب لولي الأمر يتابع منه دروس أبنائه ونتائجهم.' },
    },
    slider: {
      label: 'افتتاحية الصفحة',
      role: 'عرض شرائح',
      slide: 'شريحة',
      count: '{{number}} من {{total}}',
      position: 'الشريحة {{number}} من {{total}}: {{title}}',
      controls: 'التنقّل بين الشرائح',
      previous: 'الشريحة السابقة',
      next: 'الشريحة التالية',
      pause: 'إيقاف التبديل التلقائي',
      play: 'تشغيل التبديل التلقائي',
    },
  },
  // The round signs under the opening, one for each part of the page.
  shortcuts: {
    label: 'أقسام الصفحة',
    title: 'إلى أين تريد؟',
    programs: 'البرامج',
    classes: 'الفصول',
    news: 'الأخبار',
    start: 'كيف تبدأ',
    about: 'من نحن',
    certificate: 'الشهادات',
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
    titleNamed: 'لماذا {{name}}؟',
    title: 'نُمكّن المتعلّمين أينما كانوا',
    text: 'ما يجده المتعلّم وأهله هنا، من أول درس إلى الشهادة.',
    action: 'تعرّف على البرامج',
    // Four numbered cards (TSK-104), in the order they are numbered.
    points: {
      content: { title: 'محتوى مرتّب', text: 'وحدات ودروس بالفيديو والصوت والنصوص، تكمل فيها من آخر درس وصلت إليه.' },
      teachers: { title: 'معلّمون يتابعونك', text: 'حصص مع فصلك، وواجبات تعود إليك بملاحظات معلّميك.' },
      certificates: { title: 'اختبارات وشهادات', text: 'نتيجة اختبارك في حسابك، وشهادة برقم تسلسلي ورمز يتأكد به أي طرف.' },
      family: { title: 'أهل على اطّلاع', text: 'حساب لولي الأمر يتابع منه دروس أبنائه ونتائجهم.' },
    },
  },
  steps: {
    title: 'كيف تبدأ الدراسة؟',
    subtitle: 'أربع خطوات من اختيار البرنامج إلى متابعة دروسك.',
    // «الخطوة 01» under the line of the pins (TSK-106): the page adds the number.
    label: 'الخطوة',
    choose: {
      title: 'اختر برنامجك',
      text: 'تصفّح البرامج واقرأ نبذة كل برنامج ومحتواه ورسومه.',
    },
    signIn: {
      title: 'ادخل بحسابك',
      text: 'سجّل الدخول بحسابك لتشترك في البرنامج وتبدأ التعلّم.',
    },
    enroll: {
      title: 'التحق بفصل',
      text: 'تلتحق فورًا في البرامج المجانية، وبعد الدفع وموافقة الأكاديمية في المدفوعة.',
    },
    learn: {
      title: 'تابع دروسك',
      text: 'تجد دروسك مرتّبة في «دوراتي»، وتكمل من آخر درس وصلت إليه.',
    },
  },
  stats: {
    title: 'الأكاديمية بالأرقام',
    // The word after the figure («7 برامج»). Plurals (CH-0297): 1 `_one`, 2 `_two`, 3..10 `_few`, 11..99 `_many`,
    // 100..102 `_other`; the plain key serves 0.
    programs: 'برنامج',
    programs_one: 'برنامج',
    programs_two: 'برنامج',
    programs_few: 'برامج',
    programs_many: 'برنامجًا',
    programs_other: 'برنامج',
    lessons: 'درس',
    lessons_one: 'درس',
    lessons_two: 'درس',
    lessons_few: 'دروس',
    lessons_many: 'درسًا',
    lessons_other: 'درس',
    hours: 'ساعة دراسية',
    hours_one: 'ساعة دراسية',
    hours_two: 'ساعة دراسية',
    hours_few: 'ساعات دراسية',
    hours_many: 'ساعة دراسية',
    hours_other: 'ساعة دراسية',
    openClasses: 'فصل مفتوح الآن',
    openClasses_one: 'فصل مفتوح الآن',
    openClasses_two: 'فصل مفتوح الآن',
    openClasses_few: 'فصول مفتوحة الآن',
    openClasses_many: 'فصلًا مفتوحًا الآن',
    openClasses_other: 'فصل مفتوح الآن',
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
  cta: {
    visitorTitle: 'جاهز لتطوير مهاراتك؟',
    visitorText: 'اختر البرنامج الذي يناسبك، ثم ادخل بحسابك لتلتحق به.',
  },
}
