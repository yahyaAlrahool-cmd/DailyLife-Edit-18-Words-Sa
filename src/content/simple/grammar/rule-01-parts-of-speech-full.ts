import type { UiLang } from "@/content/simple/ui-strings";

export interface PosUiStrings {
  ov: string;
  sub?: string;
  in: string;
  ar: readonly [string, string, string, string];
  sb: readonly [string, string, string, string];
  ok: string;
  no: string;
  nx: string;
  st: string;
  re: string;
  ins: string;
  mis: string;
  lv: string;
  rv: string;
  cm: string;
  ms: string;
  go: string;
  fn: string;
  rw: string;
  pc: string;
  mi: string;
  rl: readonly [string, string, string, string];
  rvb: string;
  rsH: string;
  yr: string;
  nextRule: string;
}

export const POS_UI_STRINGS: Record<UiLang, PosUiStrings> = {
  en: {
    ov: "Parts of Speech",
    in: "Words in English belong to different grammatical categories. Each category has a specific role in building sentences and communicating meaning.",
    ar: ["Learn the Rule", "Section Practice", "Intensive Practice", "Mastery Test"],
    sb: ["9 sections", "9 questions", "6 activities", "Final result"],
    ok: "Correct! Well done.",
    no: "Not quite. Try again.",
    nx: "Next",
    st: "Start",
    re: "Try again",
    ins: "Choose the correct answer.",
    mis: "Common mistake",
    lv: "Good Understanding",
    rv: "Suggested review: Prepositions · Determiners",
    cm: "Congratulations! You have completed Parts of Speech.",
    ms: "Parts of Speech — Mastery Test",
    go: "Start the test",
    fn: "Finish",
    rw: "Section review",
    pc: "Practice",
    mi: "18 questions · all nine word classes. Your answers are checked when you finish.",
    rl: ["Needs Review", "Developing", "Good Understanding", "Strong Understanding"],
    rvb: "Review",
    rsH: "Your results",
    yr: "correct",
    nextRule: "Next rule",
  },
  ar: {
    ov: "أجزاء الكلام",
    sub: "تعرف على أنواع الكلمات في اللغة الإنجليزية وكيفية استخدامها داخل الجمل.",
    in: "تنتمي الكلمات في اللغة الإنجليزية إلى أنواع نحوية مختلفة، ولكل نوع وظيفة معينة تساعد على تكوين الجمل والتعبير عن المعنى.",
    ar: ["شرح القاعدة", "تدريبات الأقسام", "الممارسة المكثفة", "اختبار الإتقان"],
    sb: ["9 أقسام", "9 أسئلة", "6 أنشطة", "النتيجة النهائية"],
    ok: "إجابة صحيحة! أحسنت.",
    no: "ليست الإجابة الصحيحة. حاول مرة أخرى.",
    nx: "متابعة",
    st: "ابدأ",
    re: "أعد المحاولة",
    ins: "اختر التصنيف الصحيح.",
    mis: "خطأ شائع",
    lv: "فهم جيد",
    rv: "مراجعة مقترحة: حروف الجر · المحددات",
    cm: "تهانينا! لقد أكملت قاعدة أجزاء الكلام.",
    ms: "اختبار إتقان أجزاء الكلام",
    go: "ابدأ الاختبار",
    fn: "إنهاء",
    rw: "مراجعة القسم",
    pc: "تدريب",
    mi: "18 سؤالًا · أنواع الكلمات التسعة. تُراجع إجاباتك عند الإنهاء.",
    rl: ["يحتاج إلى مراجعة", "في طور التعلم", "فهم جيد", "فهم متقدم"],
    rvb: "مراجعة",
    rsH: "نتيجتك",
    yr: "صحيحة",
    nextRule: "القاعدة التالية",
  },
};

export const POS_WORD_CLASSES: ReadonlyArray<readonly [string, string]> = [
  ["Nouns", "الأسماء"],
  ["Pronouns", "الضمائر"],
  ["Verbs", "الأفعال"],
  ["Adjectives", "الصفات"],
  ["Adverbs", "الأحوال"],
  ["Prepositions", "حروف الجر"],
  ["Conjunctions", "أدوات الربط"],
  ["Interjections", "أدوات التعجب والانفعال"],
  ["Determiners", "المحددات"],
];

export type PosSectionDefinition = readonly [
  definitionEn: string,
  definitionAr: string,
  examples: readonly [string, string, string],
  commonMistake: readonly [wrongEn: string, rightEn: string, noteEn: string, noteAr: string],
];

export const POS_SECTIONS: readonly PosSectionDefinition[] = [
  [
    "A noun is a word that names a person, place, thing, animal, or idea.",
    "الاسم هو كلمة تُستخدم لتسمية شخص أو مكان أو شيء أو حيوان أو فكرة.",
    ["The *teacher* is kind.", "*Riyadh* is a large *city*.", "*Happiness* is important."],
    [
      "I need an information.",
      "I need some information.",
      "Information is normally uncountable, so we do not use “an” directly before it.",
      "كلمة Information غير معدودة عادةً، لذلك لا نستخدم معها أداة التنكير an مباشرة.",
    ],
  ],
  [
    "A pronoun is a word that replaces a noun or noun phrase to avoid unnecessary repetition.",
    "الضمير هو كلمة تحل محل الاسم أو العبارة الاسمية لتجنب تكرارها.",
    ["Ahmed is a student. *He* studies English.", "*She* called *me*.", "This book is *mine*."],
    [
      "Sara loves she.",
      "Sara loves her.",
      "After a verb we use the object pronoun “her”, not the subject pronoun “she”.",
      "بعد الفعل نستخدم ضمير المفعول her وليس ضمير الفاعل she.",
    ],
  ],
  [
    "A verb expresses an action, an event, or a state.",
    "الفعل هو كلمة تعبّر عن فعل أو حدث أو حالة.",
    ["She *writes* a letter.", "I *know* the answer.", "They *are playing*."],
    [
      "He can plays football.",
      "He can play football.",
      "After a modal verb we use the base form of the main verb.",
      "بعد الفعل الناقص (modal) نستخدم الفعل في صيغته الأساسية.",
    ],
  ],
  [
    "An adjective describes a noun or pronoun by giving more information about it.",
    "الصفة هي كلمة تصف اسمًا أو ضميرًا وتضيف معلومات عنه.",
    ["a *beautiful* house", "He looks *tired*.", "They are *smart* boys."],
    [
      "They are smarts boys.",
      "They are smart boys.",
      "Adjectives do not normally change for plural nouns.",
      "الصفات في اللغة الإنجليزية لا تُجمع عادةً عند وصف الأسماء الجمع.",
    ],
  ],
  [
    "An adverb modifies a verb, an adjective, another adverb, or sometimes a whole sentence.",
    "الحال كلمة تصف فعلًا أو صفة أو حالًا آخر، وقد توضح كيفية حدوث الفعل أو زمنه أو مكانه أو تكراره أو درجته.",
    ["She speaks *quietly*.", "I will call you *tomorrow*.", "It is *too* cold."],
    [
      "She sings beautiful.",
      "She sings beautifully.",
      "The missing word describes the verb “sings”, so we need an adverb.",
      "المطلوب كلمة تصف الفعل sings، لذلك نستخدم الحال beautifully.",
    ],
  ],
  [
    "A preposition expresses a relationship between a noun or pronoun and another word in a sentence.",
    "حرف الجر هو كلمة توضح العلاقة بين الاسم أو الضمير وكلمات أخرى في الجملة، وقد يدل على الزمان أو المكان أو الاتجاه أو علاقات أخرى.",
    ["The keys are *on* the table.", "I was born *in* 2005.", "She went *to* school."],
    [
      "I was born on 2005.",
      "I was born in 2005.",
      "We use “in” with years.",
      "نستخدم in مع السنوات.",
    ],
  ],
  [
    "A conjunction is a word that connects words, phrases, or clauses.",
    "أداة الربط هي كلمة تُستخدم لربط الكلمات أو العبارات أو الجمل ببعضها.",
    [
      "I like tea *and* coffee.",
      "She is tired, *but* she is working.",
      "I stayed home *because* I was sick.",
    ],
    [
      "Because I was tired, so I slept.",
      "Because I was tired, I slept.",
      "We do not normally use “because” and “so” together in this construction.",
      "لا نستخدم because وso معًا في هذا التركيب عادةً.",
    ],
  ],
  [
    "An interjection is a short word or expression used to express a sudden feeling, reaction, or emotion.",
    "أداة التعجب أو الانفعال هي كلمة أو تعبير قصير يُستخدم للتعبير عن شعور أو رد فعل مفاجئ.",
    ["*Wow!* That is beautiful.", "*Ouch!* That hurt.", "*Oops!* I made a mistake."],
    [
      "Wow That is amazing.",
      "Wow! That is amazing.",
      "An interjection is followed by an exclamation mark or a comma.",
      "نضع علامة تعجب أو فاصلة بعد أداة الانفعال.",
    ],
  ],
  [
    "A determiner is a word placed before a noun to identify it, specify it, or indicate quantity or possession.",
    "المحدد هو كلمة تأتي قبل الاسم لتحديده أو توضيح ملكيته أو كميته أو الإشارة إليه.",
    ["*a* book · *an* apple · *the* book", "*This* book is mine.", "I have *some* books."],
    [
      "I need a hour.",
      "I need an hour.",
      "Use “an” before a vowel sound; “hour” begins with a vowel sound.",
      "نعتمد على صوت أول حرف لا على شكله: كلمة hour تبدأ بصوت حرف علة.",
    ],
  ],
];

export const POS_CLASS_CHOICES = ["Noun", "Verb", "Adjective", "Adverb"] as const;

export const POS_INTENSIVE_TITLES: ReadonlyArray<readonly [string, string]> = [
  ["Word Sorting Challenge", "تحدي تصنيف الكلمات"],
  ["Same Word, Different Role", "الكلمة نفسها، ووظيفة مختلفة"],
  ["Same Word, Different Role", "الكلمة نفسها، ووظيفة مختلفة"],
  ["Sentence Detective", "محقق الجمل"],
  ["Find the Mistake", "اكتشف الخطأ"],
  ["Real-Life Context", "القواعد في مواقف الحياة"],
];

export type PosQuestionTuple = readonly [
  lead: string | 0,
  prompt: string,
  options: readonly string[],
  correctIndex: number,
  explanationEn: string,
  explanationAr: string,
  storyAr?: string,
  tapSentence?: string,
];

export const POS_INTENSIVE_ITEMS: readonly PosQuestionTuple[] = [
  [
    "*under*",
    "Choose the category.",
    ["Noun", "Verb", "Preposition", "Adverb"],
    2,
    "Under shows a place relationship.",
    "كلمة under تبيّن علاقة مكانية.",
  ],
  [
    "He is *fast*.",
    "What is “fast” here?",
    POS_CLASS_CHOICES,
    2,
    "Fast describes “He”, so it is an adjective.",
    "كلمة fast هنا تصف الضمير He، لذلك هي صفة.",
  ],
  [
    "He runs *fast*.",
    "What is “fast” here?",
    POS_CLASS_CHOICES,
    3,
    "Fast tells us how he runs, so it is an adverb.",
    "كلمة fast هنا تبيّن كيف يركض، لذلك هي حال.",
  ],
  [
    "The young boy plays football happily.",
    "Which word is the adverb?",
    ["young", "boy", "football", "happily"],
    3,
    "Happily describes how he plays.",
    "كلمة happily تصف كيف يلعب.",
  ],
  [
    "She is a beautifully girl.",
    "Which sentence is correct?",
    ["She is a beautiful girl.", "She is a beautifully girl.", "She is beautiful a girl."],
    0,
    "An adjective describes the noun “girl”.",
    "نستخدم الصفة Beautiful لوصف الاسم Girl، وليس الحال Beautifully.",
  ],
  [
    "Yesterday, we visited a beautiful restaurant. The waiter welcomed us warmly.",
    "Which word is an adverb?",
    ["waiter", "beautiful", "warmly", "visited"],
    2,
    "Warmly describes how the waiter welcomed us.",
    "كلمة warmly تصف كيف رحّب النادل بنا.",
    "بالأمس، زرنا مطعمًا جميلًا. رحّب بنا النادل بحرارة.",
  ],
];

export const POS_STAGE_SUBTITLES: Record<
  "d" | "e" | "m" | "p0" | "p1" | "t" | "rv",
  readonly [string, string]
> = {
  d: ["Learn", "شرح القاعدة"],
  e: ["Examples", "أمثلة"],
  m: ["Common mistake", "خطأ شائع"],
  p0: ["Practice", "تدريب"],
  p1: ["Practice", "تدريب"],
  t: ["Practice", "تدريب"],
  rv: ["Section review", "مراجعة القسم"],
};

export type PosRawMcqTuple = readonly [
  prompt: string,
  options: readonly string[],
  correctIndex: number,
  explanationEn: string,
  explanationAr: string,
];

export const POS_PRACTICE_1: readonly PosRawMcqTuple[] = [
  [
    "Which word is a noun?",
    ["teacher", "run", "happy", "quickly"],
    0,
    "Teacher names a person.",
    "كلمة teacher تسمّي شخصًا، لذلك هي اسم.",
  ],
  [
    "Which word is a pronoun?",
    ["she", "book", "run", "under"],
    0,
    "She replaces a noun, like “Sara”.",
    "كلمة she تحل محل اسم مثل Sara.",
  ],
  [
    "Which word is a verb?",
    ["table", "write", "happy", "under"],
    1,
    "Write is an action.",
    "كلمة write تدل على فعل.",
  ],
  [
    "Choose the adjective: a ___ house",
    ["beautiful", "beautifully", "run", "under"],
    0,
    "Beautiful describes the noun “house”.",
    "كلمة beautiful تصف الاسم house.",
  ],
  [
    "She speaks ___.",
    ["careful", "carefully", "care"],
    1,
    "The missing word describes how she speaks.",
    "الكلمة الناقصة تصف كيف تتحدث.",
  ],
  [
    "I was born ___ 2005.",
    ["on", "in", "at", "to"],
    1,
    "We use “in” with years.",
    "نستخدم in مع السنوات.",
  ],
  [
    "I stayed home ___ I was sick.",
    ["because", "under", "wow", "my"],
    0,
    "Because connects two clauses.",
    "كلمة because تربط جملتين.",
  ],
  [
    "Which word shows a sudden feeling?",
    ["table", "Wow", "quickly", "under"],
    1,
    "Wow expresses surprise.",
    "كلمة Wow تعبّر عن مفاجأة.",
  ],
  [
    "I need ___ hour.",
    ["a", "an", "much"],
    1,
    "Hour begins with a vowel sound.",
    "كلمة hour تبدأ بصوت حرف علة.",
  ],
];

export const POS_PRACTICE_2: ReadonlyArray<readonly [PosRawMcqTuple]> = [
  [
    [
      "Which word is an abstract noun?",
      ["happiness", "table", "dog", "phone"],
      0,
      "Happiness is an idea or feeling.",
      "كلمة happiness فكرة أو شعور.",
    ],
  ],
  [
    [
      "Sara loves ___.",
      ["she", "her", "hers"],
      1,
      "After a verb we use the object pronoun.",
      "بعد الفعل نستخدم ضمير المفعول.",
    ],
  ],
  [
    [
      "Which word is an auxiliary verb? “She is studying.”",
      ["She", "is", "studying"],
      1,
      "Is helps form the continuous tense.",
      "كلمة is فعل مساعد.",
    ],
  ],
  [
    [
      "Which word is an adjective? “He looks tired.”",
      ["He", "looks", "tired"],
      2,
      "Tired describes “He”.",
      "كلمة tired تصف الضمير He.",
    ],
  ],
  [
    [
      "I will call you ___.",
      ["tomorrow", "quietly", "carefully"],
      0,
      "Tomorrow tells us when.",
      "كلمة tomorrow تبيّن الزمن.",
    ],
  ],
  [
    [
      "She went ___ school.",
      ["to", "at", "because"],
      0,
      "To shows direction.",
      "كلمة to تبيّن الاتجاه.",
    ],
  ],
  [
    [
      "It was raining, ___ we stayed home.",
      ["so", "or", "although"],
      0,
      "So shows the result.",
      "كلمة so تبيّن النتيجة.",
    ],
  ],
  [
    [
      "___! That hurt.",
      ["Ouch", "Hooray", "Hey"],
      0,
      "Ouch expresses pain.",
      "كلمة Ouch تعبّر عن الألم.",
    ],
  ],
  [
    [
      "___ book is interesting. (near, singular)",
      ["This", "These", "Those"],
      0,
      "This is the near singular determiner.",
      "كلمة this للمفرد القريب.",
    ],
  ],
];

export type PosTapTuple = readonly [
  sentence: string,
  targetWord: string,
  instructionEn: string,
  explanationEn: string,
  explanationAr: string,
];

export const POS_TAP_PRACTICE: readonly PosTapTuple[] = [
  [
    "The teacher explained the lesson.",
    "teacher",
    "Tap a noun.",
    "Teacher names a person.",
    "كلمة teacher تسمّي شخصًا.",
  ],
  [
    "She called me yesterday.",
    "me",
    "Tap the object pronoun.",
    "Me receives the action of “called”.",
    "كلمة me ضمير مفعول يتلقى الفعل.",
  ],
  [
    "They are playing football.",
    "playing",
    "Tap the main verb.",
    "Playing carries the main meaning; “are” is auxiliary.",
    "كلمة playing هي الفعل الرئيسي، وare فعل مساعد.",
  ],
  [
    "It is a beautiful garden.",
    "beautiful",
    "Tap the adjective.",
    "Beautiful describes the noun “garden”.",
    "كلمة beautiful تصف الاسم garden.",
  ],
  [
    "She drives carefully.",
    "carefully",
    "Tap the adverb.",
    "Carefully describes how she drives.",
    "كلمة carefully تصف كيف تقود.",
  ],
  [
    "The keys are on the table.",
    "on",
    "Tap the preposition.",
    "On shows where the keys are.",
    "كلمة on تبيّن مكان المفاتيح.",
  ],
  [
    "I like tea and coffee.",
    "and",
    "Tap the conjunction.",
    "And connects two nouns.",
    "كلمة and تربط اسمين.",
  ],
  [
    "Wow! That is beautiful.",
    "Wow",
    "Tap the interjection.",
    "Wow expresses surprise.",
    "كلمة Wow تعبّر عن مفاجأة.",
  ],
  [
    "Those students are waiting.",
    "Those",
    "Tap the determiner.",
    "Those comes before “students”.",
    "كلمة those تأتي قبل الاسم students.",
  ],
];

export const POS_MASTERY_QUESTIONS: ReadonlyArray<readonly [PosRawMcqTuple, PosRawMcqTuple]> = [
  [
    [
      "Which word is a proper noun?",
      ["city", "Jeddah", "teacher", "book"],
      1,
      "Jeddah is the specific name of a place.",
      "كلمة Jeddah اسم خاص لمكان محدد.",
    ],
    [
      "Which noun is uncountable?",
      ["advice", "book", "phone", "student"],
      0,
      "Advice is not normally counted as separate units.",
      "كلمة advice غير معدودة عادةً.",
    ],
  ],
  [
    [
      "___ called me yesterday. (Sara)",
      ["Her", "She", "Hers"],
      1,
      "We need a subject pronoun before the verb.",
      "نحتاج ضمير فاعل قبل الفعل.",
    ],
    [
      "This book is ___.",
      ["my", "mine", "me"],
      1,
      "Mine replaces “my book”, so no noun follows.",
      "كلمة mine تحل محل my book فلا يأتي بعدها اسم.",
    ],
  ],
  [
    [
      "Which sentence is correct?",
      ["She can sings.", "She can sing.", "She cans sing."],
      1,
      "After “can” we use the base form.",
      "بعد can نستخدم الفعل في صيغته الأساسية.",
    ],
    [
      "Which verb is a stative verb?",
      ["run", "know", "jump", "cook"],
      1,
      "Know describes a mental state, not an action.",
      "كلمة know تصف حالة ذهنية لا فعلًا حركيًا.",
    ],
  ],
  [
    [
      "The food tastes ___.",
      ["delicious", "deliciously", "delicioused"],
      0,
      "After a linking verb we use an adjective.",
      "بعد الفعل الرابط نستخدم صفة.",
    ],
    [
      "Ali is ___ than Omar.",
      ["tall", "taller", "tallest"],
      1,
      "We compare two people with “-er … than”.",
      "نقارن بين شخصين بصيغة -er مع than.",
    ],
  ],
  [
    [
      "He runs ___.",
      ["quick", "quickly", "quickness"],
      1,
      "The word describes how he runs, so we need an adverb.",
      "الكلمة تصف كيف يركض، لذلك نحتاج حالًا.",
    ],
    [
      "I did ___ in the test.",
      ["good", "well", "goodly"],
      1,
      "Well is the adverb of good.",
      "كلمة well هي الحال المقابل لـ good.",
    ],
  ],
  [
    [
      "The meeting starts ___ 8:00.",
      ["in", "on", "at"],
      2,
      "We use “at” with clock times.",
      "نستخدم at مع الساعات.",
    ],
    [
      "The cat is ___ the chair.",
      ["under", "because", "wow"],
      0,
      "Under shows a place relationship.",
      "كلمة under تبيّن علاقة مكانية.",
    ],
  ],
  [
    [
      "___ it was raining, we went outside.",
      ["Although", "Because", "Or"],
      0,
      "Although shows a contrast.",
      "كلمة although تعبّر عن تضاد.",
    ],
    [
      "Would you like tea ___ coffee?",
      ["and", "or", "but"],
      1,
      "Or offers a choice.",
      "كلمة or تعرض خيارًا.",
    ],
  ],
  [
    [
      "Which word expresses pain?",
      ["Ouch", "Hooray", "Hey"],
      0,
      "Ouch shows sudden pain.",
      "كلمة Ouch تعبّر عن ألم مفاجئ.",
    ],
    [
      "Choose the best punctuation.",
      ["Oops! I made a mistake.", "Oops I made a mistake.", "Oops? I made a mistake."],
      0,
      "An exclamation mark shows the sudden reaction.",
      "علامة التعجب تُظهر رد الفعل المفاجئ.",
    ],
  ],
  [
    [
      "She has ___ books.",
      ["much", "many", "a little"],
      1,
      "Books is countable, so we use many.",
      "كلمة books معدودة لذلك نستخدم many.",
    ],
    [
      "___ shoes are new. (near, plural)",
      ["This", "These", "That"],
      1,
      "These is the near plural determiner.",
      "كلمة these للجمع القريب.",
    ],
  ],
];

export type PosPageDescriptor =
  | { readonly t: "o"; readonly s?: undefined; readonly n?: undefined; readonly k?: undefined }
  | {
      readonly t: "d" | "e" | "m" | "p0" | "p1" | "t" | "rv";
      readonly s: number;
      readonly n?: undefined;
      readonly k?: undefined;
    }
  | { readonly t: "x"; readonly n: number; readonly s?: undefined; readonly k?: undefined }
  | { readonly t: "mi"; readonly s?: undefined; readonly n?: undefined; readonly k?: undefined }
  | { readonly t: "mq"; readonly k: number; readonly s: number; readonly n?: undefined }
  | { readonly t: "rs"; readonly s?: undefined; readonly n?: undefined; readonly k?: undefined }
  | { readonly t: "c"; readonly s?: undefined; readonly n?: undefined; readonly k?: undefined };

export const POS_PAGES: readonly PosPageDescriptor[] = (() => {
  const pages: PosPageDescriptor[] = [{ t: "o" }];
  const sectionTypes = ["d", "e", "m", "p0", "p1", "t", "rv"] as const;
  for (let s = 0; s < 9; s += 1) {
    for (const t of sectionTypes) {
      pages.push({ t, s });
    }
  }
  for (let n = 0; n < 6; n += 1) {
    pages.push({ t: "x", n });
  }
  pages.push({ t: "mi" });
  for (let k = 0; k < 18; k += 1) {
    pages.push({ t: "mq", k, s: k % 9 });
  }
  pages.push({ t: "rs" }, { t: "c" });
  return pages;
})();

export const POS_TOTAL_PAGES = POS_PAGES.length; // 91
export const POS_SECTION_START = (s: number): number => 1 + 7 * s;
export const POS_INTENSIVE_START = 1 + 63; // 64
export const POS_MASTERY_INTRO_INDEX = POS_INTENSIVE_START + 6; // 70
export const POS_MASTERY_FIRST_Q_INDEX = POS_MASTERY_INTRO_INDEX + 1; // 71
export const POS_MASTERY_LAST_Q_INDEX = POS_MASTERY_FIRST_Q_INDEX + 17; // 88
export const POS_RESULTS_INDEX = POS_MASTERY_INTRO_INDEX + 19; // 89
export const POS_COMPLETE_INDEX = POS_RESULTS_INDEX + 1; // 90

export function isPosPracticeQuestion(page: PosPageDescriptor): boolean {
  return page.t === "p0" || page.t === "p1" || page.t === "t" || page.t === "x";
}

export function getPosQuestionForPage(index: number): PosQuestionTuple | null {
  const d = POS_PAGES[index];
  if (!d) return null;
  if (d.t === "p0") {
    const raw = POS_PRACTICE_1[d.s]!;
    return [0, raw[0], raw[1], raw[2], raw[3], raw[4]];
  }
  if (d.t === "p1") {
    const raw = POS_PRACTICE_2[d.s]![0];
    return [0, raw[0], raw[1], raw[2], raw[3], raw[4]];
  }
  if (d.t === "t") {
    const q = POS_TAP_PRACTICE[d.s]!;
    const words = q[0].split(" ");
    const targetLower = q[1].toLowerCase();
    const correctIndex = words.findIndex(
      (w) => w.replace(/[^\w]/g, "").toLowerCase() === targetLower,
    );
    return [0, q[2], words, correctIndex, q[3], q[4], "", q[0]];
  }
  if (d.t === "x") {
    return POS_INTENSIVE_ITEMS[d.n]!;
  }
  if (d.t === "mq") {
    const raw = POS_MASTERY_QUESTIONS[d.s]![Math.floor(d.k / 9) as 0 | 1];
    return [0, raw[0], raw[1], raw[2], raw[3], raw[4]];
  }
  return null;
}
