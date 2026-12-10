import {
  OXFORD_A1_FIRST_50,
  getOxfordA1EntriesByIds,
} from "@/content/simple/vocab/oxford-a1-first-50";
import {
  buildConnectedReadingForEntries,
  buildReadingCacheKey,
  extractWordsFromPassageText,
} from "@/content/simple/vocab/oxford-a1-readings";
import {
  evaluateReadingAttempt,
  tokenizeNormalizedWords,
  type ReadingAttempt,
} from "@/lib/simple/reading-recorder";
import type {
  ConnectedReadingArtifact,
  OxfordVocabularyEntry,
  SpeakingDimensionResult,
  SpeakingStageAttempt,
  SpeakingWordFeedback,
  VocabCefrLevel,
  VocabGroupSize,
  VocabStageReport,
  VocabStageRunState,
  VocabStageStoreSlice,
  WordStudyStatus,
  WritingExerciseItem,
  WritingItemSubmission,
} from "@/lib/simple/vocab-stage/schemas";

export interface VocabLevelInfo {
  cefr: VocabCefrLevel;
  labelEn: string;
  labelAr: string;
  subtitleEn: string;
  subtitleAr: string;
  entries: readonly OxfordVocabularyEntry[];
}

export const VOCAB_LEVEL_CATALOG: readonly VocabLevelInfo[] = [
  {
    cefr: "A1",
    labelEn: "Beginner",
    labelAr: "مبتدئ",
    subtitleEn: "",
    subtitleAr: "",
    entries: OXFORD_A1_FIRST_50,
  },
  {
    cefr: "A2",
    labelEn: "Elementary",
    labelAr: "ابتدائي",
    subtitleEn: "Coming soon",
    subtitleAr: "قريباً",
    entries: [],
  },
  {
    cefr: "B1",
    labelEn: "Intermediate",
    labelAr: "متوسط",
    subtitleEn: "Coming soon",
    subtitleAr: "قريباً",
    entries: [],
  },
  {
    cefr: "B2",
    labelEn: "Upper-Intermediate",
    labelAr: "فوق المتوسط",
    subtitleEn: "Coming soon",
    subtitleAr: "قريباً",
    entries: [],
  },
];

export interface LevelProgressStats {
  cefr: VocabCefrLevel;
  active: boolean;
  total: number;
  knownIds: string[];
  learnedIds: string[];
  knownCount: number;
  learnedCount: number;
  passedCount: number;
  remainingCount: number;
  pct: number;
  placementDone: boolean;
  placementCursor: number;
}

export function getLevelEntries(cefr: VocabCefrLevel): readonly OxfordVocabularyEntry[] {
  return VOCAB_LEVEL_CATALOG.find((item) => item.cefr === cefr)?.entries ?? [];
}

export function getLevelProgressStats(
  slice: VocabStageStoreSlice,
  cefr: VocabCefrLevel,
): LevelProgressStats {
  const entries = getLevelEntries(cefr);
  const validIdSet = new Set(entries.map((e) => e.id));
  const rawKnown = slice.knownByLevel?.[cefr] ?? [];
  const rawCompleted =
    cefr === "A1"
      ? Array.from(
          new Set([...(slice.completedEntryIds ?? []), ...(slice.completedByLevel?.[cefr] ?? [])]),
        )
      : (slice.completedByLevel?.[cefr] ?? []);

  const knownSet = new Set(rawKnown.filter((id) => validIdSet.has(id)));
  const learnedSet = new Set(rawCompleted.filter((id) => validIdSet.has(id) && !knownSet.has(id)));

  const total = entries.length;
  const knownCount = knownSet.size;
  const learnedCount = learnedSet.size;
  const passedCount = knownCount + learnedCount;
  const remainingCount = Math.max(0, total - passedCount);
  const pct = total > 0 ? Math.round((passedCount / total) * 100) : 0;

  return {
    cefr,
    active: total > 0,
    total,
    knownIds: [...knownSet],
    learnedIds: [...learnedSet],
    knownCount,
    learnedCount,
    passedCount,
    remainingCount,
    pct,
    placementDone: Boolean(slice.placementDoneByLevel?.[cefr]),
    placementCursor: Math.max(0, Math.min(total, slice.placementCursorByLevel?.[cefr] ?? 0)),
  };
}

export interface GroupAssignmentPlan {
  mode: "sequential" | "revision";
  entries: OxfordVocabularyEntry[];
  startOrder: number;
  endOrder: number;
  requestedCount: VocabGroupSize;
  remainingUncompletedCount: number;
  allA1Completed: boolean;
}

export function getNextEligibleAssignment(
  slice: VocabStageStoreSlice,
  cefr: VocabCefrLevel,
  requestedCount: number,
): GroupAssignmentPlan {
  const entries = getLevelEntries(cefr);
  const stats = getLevelProgressStats(slice, cefr);
  const passedSet = new Set([...stats.knownIds, ...stats.learnedIds]);
  const eligible = entries
    .filter((entry) => !passedSet.has(entry.id))
    .sort((a, b) => a.order - b.order);

  const safeRequested = Math.max(1, Math.floor(requestedCount));

  if (eligible.length === 0) {
    const revEntries = entries.slice(0, Math.min(safeRequested, entries.length));
    return {
      mode: "revision",
      entries: revEntries,
      startOrder: revEntries[0]?.order ?? 1,
      endOrder: revEntries[revEntries.length - 1]?.order ?? revEntries.length,
      requestedCount: revEntries.length || 1,
      remainingUncompletedCount: 0,
      allA1Completed: entries.length > 0,
    };
  }

  const assigned = eligible.slice(0, Math.min(safeRequested, eligible.length));
  return {
    mode: "sequential",
    entries: assigned,
    startOrder: assigned[0]!.order,
    endOrder: assigned[assigned.length - 1]!.order,
    requestedCount: assigned.length,
    remainingUncompletedCount: eligible.length,
    allA1Completed: false,
  };
}

export function getNextSequentialAssignment(
  slice: VocabStageStoreSlice,
  requestedCount: VocabGroupSize,
): GroupAssignmentPlan {
  const stats = getLevelProgressStats(slice, "A1");
  const knownSet = new Set(stats.knownIds);
  const completedSet = new Set(stats.learnedIds);
  const passedSet = new Set([...knownSet, ...completedSet]);

  const uncompletedFromCursor = OXFORD_A1_FIRST_50.filter(
    (entry) => entry.order >= slice.nextCursorOrder && !passedSet.has(entry.id),
  );
  const fallbackUncompleted =
    uncompletedFromCursor.length > 0
      ? uncompletedFromCursor
      : OXFORD_A1_FIRST_50.filter((entry) => !passedSet.has(entry.id));

  if (fallbackUncompleted.length === 0) {
    const entries = OXFORD_A1_FIRST_50.slice(0, Math.max(1, requestedCount));
    return {
      mode: "revision",
      entries,
      startOrder: entries[0]?.order ?? 1,
      endOrder: entries[entries.length - 1]?.order ?? entries.length,
      requestedCount: entries.length || 1,
      remainingUncompletedCount: 0,
      allA1Completed: true,
    };
  }

  const assigned = fallbackUncompleted.slice(0, Math.max(1, requestedCount));
  return {
    mode: "sequential",
    entries: assigned,
    startOrder: assigned[0]!.order,
    endOrder: assigned[assigned.length - 1]!.order,
    requestedCount: assigned.length,
    remainingUncompletedCount: fallbackUncompleted.length,
    allA1Completed: false,
  };
}

export function getRevisionAssignment(
  startOrder: number,
  count: VocabGroupSize,
): GroupAssignmentPlan {
  const filtered = OXFORD_A1_FIRST_50.filter((e) => e.order >= startOrder).slice(0, count);
  const entries = filtered.length > 0 ? filtered : OXFORD_A1_FIRST_50.slice(0, count);
  return {
    mode: "revision",
    entries,
    startOrder: entries[0]?.order ?? 1,
    endOrder: entries[entries.length - 1]?.order ?? entries.length,
    requestedCount: entries.length || count,
    remainingUncompletedCount: 0,
    allA1Completed: false,
  };
}

export function getOrBuildReadingArtifact(
  slice: VocabStageStoreSlice,
  entries: readonly OxfordVocabularyEntry[],
): {
  reading: ConnectedReadingArtifact;
  cached: boolean;
  updatedCache: Record<string, ConnectedReadingArtifact>;
} {
  const sorted = [...entries].sort((a, b) => a.order - b.order);
  const cacheKey = buildReadingCacheKey(sorted);
  const existing = slice.cachedReadings[cacheKey];
  if (
    existing &&
    existing.coveredEntryIds.length >= sorted.length &&
    sorted.every((e) => existing.coveredEntryIds.includes(e.id))
  ) {
    return {
      reading: existing,
      cached: true,
      updatedCache: slice.cachedReadings,
    };
  }
  const built = buildConnectedReadingForEntries(sorted);
  return {
    reading: built,
    cached: false,
    updatedCache: {
      ...slice.cachedReadings,
      [built.cacheKey]: built,
    },
  };
}

export function createVocabStageRun(
  slice: VocabStageStoreSlice,
  plan: GroupAssignmentPlan,
  textSizeLevel = 5,
): { run: VocabStageRunState; reading: ConnectedReadingArtifact; nextSlice: VocabStageStoreSlice } {
  const now = new Date().toISOString();
  const { reading, updatedCache } = getOrBuildReadingArtifact(slice, plan.entries);
  const entryIds = plan.entries.map((e) => e.id);
  const wordStudyById: Record<string, WordStudyStatus> = {};
  for (const id of entryIds) {
    wordStudyById[id] = {
      listened: false,
      spokenChecked: false,
      typedCompleted: false,
      completed: false,
    };
  }

  const resolvedCefr: VocabCefrLevel = plan.entries[0]?.cefr ?? "A1";
  const run: VocabStageRunState = {
    runId: `vocab-${reading.cacheKey}-${Date.now()}`,
    cefr: resolvedCefr,
    mode: plan.mode,
    groupSize: plan.requestedCount,
    startOrder: plan.startOrder,
    endOrder: plan.endOrder,
    entryIds,
    currentStep: "words",
    currentWordIdx: 0,
    wordStudyById,
    readingCacheKey: reading.cacheKey,
    readingListened: false,
    readingCompleted: false,
    readingTextSizeLevel: textSizeLevel,
    writingASubmissions: {},
    writingADrafts: {},
    writingASentenceIdx: 0,
    writingACompleted: false,
    writingBSubmissions: {},
    writingBDrafts: {},
    writingBCompleted: false,
    speakingAttempts: [],
    speakingCompleted: false,
    roundNumber: 1,
    roundReadingsByNumber: {},
    roundTargetWords: [],
    pickWordsSelected: [],
    pickWordsHaloActive: false,
    sessionPracticedWords: [],
    pickWordsHistory: [],
    assessmentAnswers: {},
    assessmentSubmitted: false,
    assessmentScorePct: null,
    assessmentNeedsReviewEntryIds: [],
    masteryConfirmedAt: null,
    startedAt: now,
    updatedAt: now,
    completedAt: null,
  };

  return {
    run,
    reading,
    nextSlice: {
      ...slice,
      selectedCefr: resolvedCefr,
      selectedGroupSize: plan.requestedCount,
      cachedReadings: updatedCache,
      activeRun: run,
    },
  };
}

export interface ReadingSentenceItem {
  id: string;
  text: string;
  arabic: string;
}

function splitParagraphSentences(text: string): string[] {
  const normalized = text.replace(/\s+/g, " ").trim();
  if (!normalized) return [];
  const matches = normalized.match(/[^.!?؟]+[.!?؟]+(?:['"»”)]+)?|[^.!?؟]+$/g);
  return (matches ?? [normalized]).map((s) => s.trim()).filter(Boolean);
}

export function splitReadingIntoSentences(
  reading: ConnectedReadingArtifact,
): ReadingSentenceItem[] {
  const out: ReadingSentenceItem[] = [];
  reading.paragraphs.forEach((para, pIdx) => {
    const enParts = splitParagraphSentences(para.text);
    const arParts = splitParagraphSentences(para.arabic);
    enParts.forEach((sentence, sIdx) => {
      const arMatch =
        arParts.length === enParts.length
          ? (arParts[sIdx] ?? para.arabic)
          : enParts.length > 0 && arParts.length > 0
            ? (arParts[
                Math.min(arParts.length - 1, Math.floor((sIdx * arParts.length) / enParts.length))
              ] ?? para.arabic)
            : para.arabic;
      out.push({
        id: `${para.id}-s${pIdx + 1}-${sIdx + 1}`,
        text: sentence,
        arabic: arMatch,
      });
    });
  });
  return out;
}

export function buildUnifiedWritingBItem(
  entries: readonly OxfordVocabularyEntry[],
  readingCacheKey: string,
  customTargetWords?: readonly string[],
): WritingExerciseItem {
  const customClean = (customTargetWords ?? []).map((w) => w.trim()).filter((w) => w.length > 0);
  if (customClean.length > 0) {
    const matchedEntries = customClean
      .map((w) =>
        entries.find(
          (e) =>
            e.word.toLowerCase() === w.toLowerCase() ||
            e.acceptedForms.some((f) => f.toLowerCase() === w.toLowerCase()),
        ),
      )
      .filter((e): e is OxfordVocabularyEntry => Boolean(e));
    const sampleWords = customClean.slice(0, 3).join(", ");
    return {
      id: `${readingCacheKey}:wb-free`,
      activity: "vocabulary_based",
      kind: "vocab_connected_paragraph",
      titleEn: "Write with your picked words",
      titleAr: "اكتب بالكلمات التي اخترتها",
      instructionEn: "Write 2–3 short sentences using the words you selected.",
      instructionAr: "اكتب فقرة قصيرة من جملتين إلى ثلاث جمل باستخدام الكلمات التي اخترتها.",
      promptEn: "Write a short paragraph using these words:",
      promptAr: "اكتب فقرة قصيرة باستخدام هذه الكلمات",
      targetEntryIds: matchedEntries.map((e) => e.id),
      targetWords: customClean,
      targetCollocations: [],
      hintEn: sampleWords ? `Try using: ${sampleWords}` : "",
      hintAr: "اكتب جملتين بسيطتين وواضحتين.",
      minWords: Math.min(8, Math.max(4, customClean.length * 2)),
      modelAnswerEn:
        customClean.length >= 2
          ? `Every morning I use ${customClean[0]} and ${customClean[1]} in a clear sentence.`
          : `I practice ${customClean[0]} in my notebook today.`,
      modelAnswerAr: "أتدرب على استخدام الكلمات التي اخترتها في جمل واضحة اليوم.",
      keyConcepts: customClean,
    };
  }

  const focus = entries.slice(0, Math.min(6, entries.length));
  const targetWords = focus.map((e) => e.acceptedForms[0] ?? e.word);
  const targetEntryIds = focus.map((e) => e.id);
  const sampleWords = targetWords.slice(0, 3).join(", ");
  return {
    id: `${readingCacheKey}:wb-free`,
    activity: "vocabulary_based",
    kind: "vocab_connected_paragraph",
    titleEn: "Write with your words",
    titleAr: "اكتب باستخدام كلماتك",
    instructionEn: "Write 2–3 short sentences using some of today's words.",
    instructionAr: "اكتب فقرة قصيرة من جملتين إلى ثلاث جمل باستخدام هذه الكلمات.",
    promptEn: "Write a short paragraph using these words:",
    promptAr: "اكتب فقرة قصيرة باستخدام هذه الكلمات",
    targetEntryIds,
    targetWords,
    targetCollocations: [],
    hintEn: sampleWords ? `Try using: ${sampleWords}` : "",
    hintAr: "اكتب جملتين بسيطتين وواضحتين.",
    minWords: Math.min(8, Math.max(4, focus.length * 2)),
    modelAnswerEn:
      focus
        .slice(0, 3)
        .map((e) => e.examples[0]?.en ?? "")
        .filter(Boolean)
        .join(" ") || "I practice my new words every day.",
    modelAnswerAr:
      focus
        .slice(0, 3)
        .map((e) => e.examples[0]?.ar ?? "")
        .filter(Boolean)
        .join(" ") || "أتدرب على كلماتي الجديدة كل يوم.",
    keyConcepts: targetWords,
  };
}

export function readingArtifactToStoryPart(
  reading: ConnectedReadingArtifact,
  partNumber = 1,
  level: VocabCefrLevel = "A1",
): import("@/lib/simple/schemas").StoryPart {
  const sentences: import("@/lib/simple/schemas").StorySentence[] = [];
  reading.paragraphs.forEach((para, idx) => {
    const cleanText = para.text.replace(/\s+/g, " ").trim();
    const cleanAr = para.arabic.replace(/\s+/g, " ").trim();
    if (!cleanText) return;
    sentences.push({
      text: cleanText,
      startMs: null,
      endMs: null,
      newWords: idx === 0 ? [...reading.usedWords] : [],
      arabic: cleanAr || null,
    });
  });
  return {
    id: reading.cacheKey,
    storyId: reading.cacheKey,
    partNumber,
    title: reading.titleEn,
    level,
    audioUrl: null,
    durationSec: null,
    sentences,
    pages: [],
    writingQuestions: [],
    speakingPrompt: "Read the passage aloud clearly.",
    grammarStageId: 1,
  };
}

export function getSessionPracticedWordSet(
  run: VocabStageRunState,
  entries: readonly OxfordVocabularyEntry[],
): Set<string> {
  const set = new Set<string>();
  const addToken = (raw: string, allowSingleChar = false) => {
    const clean = raw
      .trim()
      .toLowerCase()
      .replace(/^[^a-z]+|[^a-z]+$/g, "");
    if (!clean) return;
    if (!allowSingleChar && clean.length < 2) return;
    set.add(clean);
  };

  // Words from the active session's studied / assigned Oxford group
  for (const entry of entries) {
    const study = run.wordStudyById[entry.id];
    const hasRunProgress =
      Boolean(
        study?.completed || study?.typedCompleted || study?.spokenChecked || study?.listened,
      ) ||
      run.readingCompleted ||
      run.writingACompleted ||
      run.writingBCompleted ||
      run.speakingCompleted;
    if (hasRunProgress || entries.length > 0) {
      for (const piece of entry.word.split(/[,\s/]+/)) {
        addToken(piece, false);
      }
      for (const form of entry.acceptedForms) {
        addToken(form, false);
      }
    }
  }

  // Words explicitly practiced across Pick Words rounds and Writing B submissions
  for (const w of run.sessionPracticedWords ?? []) {
    addToken(w, true);
  }
  for (const w of run.roundTargetWords ?? []) {
    addToken(w, true);
  }
  for (const hist of run.pickWordsHistory ?? []) {
    for (const w of hist.words) {
      addToken(w, true);
    }
  }
  for (const sub of Object.values(run.writingBSubmissions ?? {})) {
    for (const w of sub.matchedTargetWords) {
      addToken(w, false);
    }
  }

  return set;
}

export function buildVocabAssessmentItems(
  entries: readonly OxfordVocabularyEntry[],
  sessionPracticedWords: readonly string[] = [],
  maxItems = 6,
): VocabStageAssessmentItemList {
  const poolEntries: OxfordVocabularyEntry[] = [];
  const seenIds = new Set<string>();

  for (const e of entries) {
    if (!seenIds.has(e.id)) {
      seenIds.add(e.id);
      poolEntries.push(e);
    }
  }

  // Include any Oxford A1 entry matching picked/practiced words from this session
  const practicedLower = new Set(sessionPracticedWords.map((w) => w.toLowerCase()));
  for (const extra of OXFORD_A1_FIRST_50) {
    if (seenIds.has(extra.id)) continue;
    const hit =
      practicedLower.has(extra.word.toLowerCase()) ||
      extra.acceptedForms.some((f) => practicedLower.has(f.toLowerCase()));
    if (hit) {
      seenIds.add(extra.id);
      poolEntries.push(extra);
    }
  }

  const targetList = poolEntries.slice(0, Math.min(maxItems, poolEntries.length));
  const distractorPool = OXFORD_A1_FIRST_50;
  const items: import("@/lib/simple/vocab-stage/schemas").VocabAssessmentItem[] = [];

  targetList.forEach((entry, idx) => {
    const kindIdx = idx % 3;
    const primaryForm = entry.acceptedForms[0] ?? entry.word;
    const wrongEntries = distractorPool
      .filter((d) => d.id !== entry.id)
      .slice((idx * 5) % Math.max(1, distractorPool.length - 4));
    const distractors = (
      wrongEntries.length >= 3 ? wrongEntries : distractorPool.filter((d) => d.id !== entry.id)
    ).slice(0, 3);

    if (kindIdx === 0) {
      const correctOption = entry.definitionEn;
      const rawOptions = [correctOption, ...distractors.map((d) => d.definitionEn)];
      const rotateBy = idx % rawOptions.length;
      const options = [...rawOptions.slice(rotateBy), ...rawOptions.slice(0, rotateBy)];
      items.push({
        id: `assess-${entry.id}-meaning`,
        entryId: entry.id,
        word: entry.word,
        kind: "meaning_mcq",
        promptEn: `What does "${entry.word}" mean?`,
        promptAr: `ما معنى كلمة "${entry.word}"؟`,
        options,
        correctIndex: options.indexOf(correctOption),
        explanationEn: `"${entry.word}" (${entry.partOfSpeech}) means: ${entry.definitionEn}`,
        explanationAr: `"${entry.word}" تعني: ${entry.arabicTranslation}.`,
      });
      return;
    }

    if (kindIdx === 1) {
      // Independent sentence cloze from entry.examples (not latest Pick Words passage)
      const example = entry.examples[2] ??
        entry.examples[1] ??
        entry.examples[0] ?? {
          en: `I can use ${primaryForm} in a simple sentence.`,
          ar: entry.arabicTranslation,
        };
      const matchForm =
        entry.acceptedForms.find((f) =>
          new RegExp(`\\b${escapeRegExp(f)}\\b`, "i").test(example.en),
        ) ?? primaryForm;
      const blanked = example.en.replace(
        new RegExp(`\\b${escapeRegExp(matchForm)}\\b`, "i"),
        "_____",
      );
      const rawOptions = [matchForm, ...distractors.map((d) => d.acceptedForms[0] ?? d.word)];
      const rotateBy = (idx + 1) % rawOptions.length;
      const options = [...rawOptions.slice(rotateBy), ...rawOptions.slice(0, rotateBy)];
      items.push({
        id: `assess-${entry.id}-cloze`,
        entryId: entry.id,
        word: entry.word,
        kind: "example_cloze",
        promptEn: `Choose the best word to complete the sentence:`,
        promptAr: `اختر الكلمة المناسبة لإكمال الجملة:`,
        contextSentenceEn: blanked.includes("_____") ? blanked : `${example.en} (Focus: _____)`,
        options,
        correctIndex: options.indexOf(matchForm),
        explanationEn: `Complete sentence: "${example.en}"`,
        explanationAr: example.ar,
      });
      return;
    }

    // Collocation / phrase recall
    const col = entry.collocations[0];
    const correctPhrase = col?.phrase ?? primaryForm;
    const rawOptions = [
      correctPhrase,
      ...distractors.map((d) => d.collocations[0]?.phrase ?? d.acceptedForms[0] ?? d.word),
    ];
    const rotateBy = (idx + 2) % rawOptions.length;
    const options = [...rawOptions.slice(rotateBy), ...rawOptions.slice(0, rotateBy)];
    items.push({
      id: `assess-${entry.id}-collocation`,
      entryId: entry.id,
      word: entry.word,
      kind: "collocation_mcq",
      promptEn: `Which natural phrase correctly uses "${entry.word}"?`,
      promptAr: `أي تعبير شائع يستخدم كلمة "${entry.word}" بشكل صحيح؟`,
      options,
      correctIndex: options.indexOf(correctPhrase),
      explanationEn: col?.exampleEn ?? entry.examples[0]?.en ?? `Use "${correctPhrase}" naturally.`,
      explanationAr: col?.arabic ?? entry.arabicTranslation,
    });
  });

  return items;
}

type VocabStageAssessmentItemList =
  import("@/lib/simple/vocab-stage/schemas").VocabAssessmentItem[];

export function gradeVocabAssessment(
  items: readonly import("@/lib/simple/vocab-stage/schemas").VocabAssessmentItem[],
  answers: Readonly<Record<string, number>>,
): {
  correctCount: number;
  totalCount: number;
  scorePct: number;
  wrongEntryIds: string[];
} {
  if (items.length === 0) {
    return { correctCount: 0, totalCount: 0, scorePct: 100, wrongEntryIds: [] };
  }
  let correctCount = 0;
  const wrongSet = new Set<string>();
  for (const item of items) {
    const selectedIdx = answers[item.id];
    if (selectedIdx === item.correctIndex) {
      correctCount += 1;
    } else {
      wrongSet.add(item.entryId);
    }
  }
  const scorePct = Math.round((correctCount / items.length) * 100);
  return {
    correctCount,
    totalCount: items.length,
    scorePct,
    wrongEntryIds: [...wrongSet],
  };
}

function escapeRegExp(value: string): string {
  return value.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
}

interface GrammarPitfallRule {
  pattern: RegExp;
  issueEn: string;
  issueAr: string;
  applyFix: (text: string) => string;
}

const ARABIC_LEARNER_WRITING_RULES: readonly GrammarPitfallRule[] = [
  {
    pattern: /\barriv(e|es|ed|ing)\s+to\b/i,
    issueEn:
      "Do not use 'arrive to'. Use 'arrive at' (airport/building) or 'arrive in' (city/country).",
    issueAr:
      "لا نستخدم arrive to؛ الصحيح arrive at للمباني والأماكن مثل المطار، أو arrive in للمدن والدول.",
    applyFix: (t) => t.replace(/\barriv(e|es|ed|ing)\s+to\b/gi, "arriv$1 at"),
  },
  {
    pattern: /\ban\s+advice\b|\badvices\b/i,
    issueEn:
      "'Advice' is uncountable. Write 'some advice' or 'a piece of advice' (never 'an advice' or 'advices').",
    issueAr:
      "كلمة advice غير معدودة؛ اكتب some advice أو a piece of advice وليس an advice أو advices.",
    applyFix: (t) =>
      t.replace(/\ban\s+advice\b/gi, "some advice").replace(/\badvices\b/gi, "advice"),
  },
  {
    pattern: /\ban\s+information\b|\binformations\b/i,
    issueEn: "'Information' is uncountable. Use 'some information' instead of 'an information'.",
    issueAr: "كلمة information غير معدودة؛ استخدم some information.",
    applyFix: (t) =>
      t
        .replace(/\ban\s+information\b/gi, "some information")
        .replace(/\binformations\b/gi, "information"),
  },
  {
    pattern: /\b(i\s+am|i'm|he\s+is|she\s+is|they\s+are|we\s+are)\s+agree\b/i,
    issueEn: "Use 'agree' directly without 'am/is/are' (e.g., 'I agree' or 'I agree with you').",
    issueAr: "نستخدم الفعل agree مباشرة بدون am/is/are (نقول I agree وليس I am agree).",
    applyFix: (t) =>
      t
        .replace(/\b(i\s+am|i'm)\s+agree\b/gi, "I agree")
        .replace(/\b(he|she)\s+is\s+agree\b/gi, "$1 agrees")
        .replace(/\b(they|we)\s+are\s+agree\b/gi, "$1 agree"),
  },
  {
    pattern: /\bafraid\s+from\b/i,
    issueEn: "Use 'afraid of' rather than 'afraid from'.",
    issueAr: "نستخدم حرف الجر of مع afraid (نقول afraid of وليس afraid from).",
    applyFix: (t) => t.replace(/\bafraid\s+from\b/gi, "afraid of"),
  },
  {
    pattern: /\banswer\s+to\s+(the\s+|my\s+|your\s+|this\s+)?question/i,
    issueEn: "As a verb, 'answer' takes no 'to': say 'answer the question'.",
    issueAr: "عند استخدام answer كفعل لا نضع بعده to: نقول answer the question.",
    applyFix: (t) => t.replace(/\banswer\s+to\s+/gi, "answer "),
  },
  {
    pattern: /\b(i|he|she|we|they)\s+ago\b|\bago\s+(two|three|four|five|ten|a\s+few|many)\s+/i,
    issueEn: "'Ago' comes AFTER the time expression (e.g., 'two years ago', not 'ago two years').",
    issueAr: "تأتي ago بعد المدة الزمنية دائماً (مثل two years ago وليس قبلها).",
    applyFix: (t) =>
      t.replace(
        /\bago\s+(two|three|four|five|ten|a\s+few|many)\s+(days?|weeks?|months?|years?|minutes?|hours?)\b/gi,
        "$1 $2 ago",
      ),
  },
];

export function evaluateWritingSubmission(
  item: WritingExerciseItem,
  rawText: string,
  allEntries: readonly OxfordVocabularyEntry[],
): WritingItemSubmission {
  const trimmed = rawText.replace(/\s+/g, " ").trim();
  const words = extractWordsFromPassageText(trimmed);
  const entryById = new Map(allEntries.map((e) => [e.id, e]));

  const strengthsEn: string[] = [];
  const strengthsAr: string[] = [];
  const issuesEn: string[] = [];
  const issuesAr: string[] = [];

  // Target word checking
  const matchedTargetWords: string[] = [];
  const missingTargetWords: string[] = [];

  for (const id of item.targetEntryIds) {
    const entry = entryById.get(id);
    if (!entry) continue;
    const hit = entry.acceptedForms.some((form) =>
      new RegExp(`\\b${escapeRegExp(form.toLowerCase())}\\b`, "i").test(trimmed),
    );
    if (hit) {
      matchedTargetWords.push(entry.word);
    } else {
      missingTargetWords.push(entry.word);
    }
  }

  // Also check explicit targetWords not already checked via targetEntryIds
  const checkedLower = new Set(
    [...matchedTargetWords, ...missingTargetWords].map((w) => w.toLowerCase()),
  );
  for (const w of item.targetWords) {
    if (item.targetEntryIds.length > 0 && checkedLower.has(w.toLowerCase())) continue;
    const matchedViaEntry =
      item.targetEntryIds.length > 0 &&
      item.targetEntryIds.some((id) => {
        const e = entryById.get(id);
        return e && e.acceptedForms.some((f) => f.toLowerCase() === w.toLowerCase());
      });
    if (matchedViaEntry) continue;
    const hit = new RegExp(`\\b${escapeRegExp(w.toLowerCase())}\\b`, "i").test(trimmed);
    if (hit) matchedTargetWords.push(w);
    else missingTargetWords.push(w);
  }

  let fixedText = trimmed;
  let grammarPenalty = 0;

  for (const rule of ARABIC_LEARNER_WRITING_RULES) {
    if (rule.pattern.test(trimmed)) {
      issuesEn.push(rule.issueEn);
      issuesAr.push(rule.issueAr);
      fixedText = rule.applyFix(fixedText);
      grammarPenalty += 18;
    }
  }

  // Capitalization & punctuation checks
  if (trimmed.length > 0 && !/^[A-Z]/.test(trimmed)) {
    issuesEn.push("Start your sentence with a capital letter.");
    issuesAr.push("ابدأ الجملة بحرف كبير (Capital letter).");
    fixedText = fixedText.charAt(0).toUpperCase() + fixedText.slice(1);
    grammarPenalty += 8;
  } else if (trimmed.length > 0) {
    strengthsEn.push("Starts cleanly with a capital letter.");
    strengthsAr.push("بدأت الجملة بحرف كبير بشكل صحيح.");
  }

  if (trimmed.length > 0 && !/[.!?]$/.test(trimmed)) {
    issuesEn.push("End your sentence with a period (.) or question mark (?).");
    issuesAr.push("أنهِ الجملة بنقطة (.) أو علامة استفهام (?).");
    fixedText = `${fixedText}.`;
    grammarPenalty += 8;
  } else if (trimmed.length > 0) {
    strengthsEn.push("Good end punctuation.");
    strengthsAr.push("علامة الترقيم في نهاية الجملة سليمة.");
  }

  // Lowercase standalone 'i'
  if (/\bi\b/.test(trimmed)) {
    issuesEn.push("Always write the pronoun 'I' as a capital letter.");
    issuesAr.push("اكتب الضمير I (أنا) بحرف كبير دائماً.");
    fixedText = fixedText.replace(/\bi\b/g, "I");
    grammarPenalty += 6;
  }

  // Length check
  if (words.length < item.minWords) {
    issuesEn.push(
      `Too short (${words.length} words). Write at least ${item.minWords} words for a complete A1 answer.`,
    );
    issuesAr.push(
      `الإجابة قصيرة (${words.length} كلمات). اكتب ${item.minWords} كلمات على الأقل لتكوين جملة كاملة.`,
    );
  } else {
    strengthsEn.push(`Good detail length (${words.length} words).`);
    strengthsAr.push(`طول الإجابة مناسب (${words.length} كلمات).`);
  }

  // Target words & concept relevance
  if (matchedTargetWords.length > 0) {
    strengthsEn.push(`Used target vocabulary: ${matchedTargetWords.join(", ")}.`);
    strengthsAr.push(`وظّفت كلمات مستهدفة بنجاح: ${matchedTargetWords.join("، ")}.`);
  }
  if (missingTargetWords.length > 0 && item.activity === "vocabulary_based") {
    const requiredNeeded =
      item.kind === "vocab_connected_paragraph"
        ? Math.min(3, Math.max(1, item.targetWords.length))
        : item.targetEntryIds.length;
    if (matchedTargetWords.length < Math.max(1, requiredNeeded)) {
      issuesEn.push(`Try to include: ${missingTargetWords.join(", ")}.`);
      issuesAr.push(`حاول تضمين الكلمات التالية: ${missingTargetWords.join("، ")}.`);
    }
  }

  // Text-based relevance check
  if (item.activity === "text_based" && item.keyConcepts.length > 0 && trimmed.length > 0) {
    const lowerTokens = new Set(words);
    const conceptHits = item.keyConcepts.filter((c) => lowerTokens.has(c.toLowerCase()));
    if (conceptHits.length === 0) {
      issuesEn.push("Connect your sentence more closely to the details in the Reading passage.");
      issuesAr.push("اربط جملتك بشكل أوضح بالتفاصيل الواردة في نص القراءة.");
      grammarPenalty += 15;
    } else {
      strengthsEn.push("Clearly connected to the Reading passage.");
      strengthsAr.push("الإجابة مرتبطة بوضوح بأحداث نص القراءة.");
    }
  }

  // Compute score
  let score = 100;
  if (words.length === 0) {
    score = 0;
  } else {
    if (words.length < item.minWords) {
      score -= Math.min(35, (item.minWords - words.length) * 8);
    }
    const totalTargets = Math.max(1, item.targetEntryIds.length || item.targetWords.length);
    if (item.activity === "vocabulary_based") {
      const targetNeed =
        item.kind === "vocab_connected_paragraph" ? Math.min(3, totalTargets) : totalTargets;
      const missingRatio = Math.max(0, targetNeed - matchedTargetWords.length) / targetNeed;
      score -= Math.round(missingRatio * 35);
    }
    score -= grammarPenalty;
    score = Math.max(20, Math.min(100, score));
  }

  const passed = words.length >= item.minWords && score >= 65;

  return {
    itemId: item.id,
    activity: item.activity,
    userText: rawText,
    scorePct: score,
    passed,
    matchedTargetWords,
    missingTargetWords,
    strengthsEn,
    strengthsAr,
    issuesEn,
    issuesAr,
    correctedExampleEn:
      issuesEn.length > 0 && fixedText !== trimmed && words.length >= item.minWords
        ? fixedText
        : item.modelAnswerEn,
    correctedExampleAr: item.modelAnswerAr,
    updatedAt: new Date().toISOString(),
  };
}

// Known browser Web Speech API homophones / contractions on this A1 vocabulary set
const LIKELY_STT_EQUIVALENTS: Record<string, readonly string[]> = {
  a: ["uh", "ah", "the"],
  an: ["and", "in", "on"],
  and: ["an", "end", "in"],
  april: ["april", "aprils"],
  august: ["august", "augusts"],
  aunt: ["ant", "arent", "aren't"],
  autumn: ["autumn", "ottoman", "awesome"],
  awesome: ["awesome", "autumn", "osama"],
  air: ["heir", "err", "ere"],
  all: ["awl", "hall"],
  hour: ["our"],
  our: ["hour", "are"],
  nadias: ["nadia", "nadia's", "nadya"],
  nadia: ["nadiya", "nadya"],
  tariq: ["tarek", "tarik", "tareq"],
  sami: ["sammy", "sammy's", "sam"],
  four: ["4", "for"],
  five: ["5"],
  ten: ["10"],
  two: ["2", "to", "too"],
  three: ["3"],
};

export function analyzeSpeakingAttempt(params: {
  attempt: ReadingAttempt;
  reading: ConnectedReadingArtifact;
  targetEntries: readonly OxfordVocabularyEntry[];
  micUnavailable: boolean;
}): SpeakingStageAttempt {
  const { attempt, reading, targetEntries, micUnavailable } = params;
  const fullText = reading.paragraphs.map((p) => p.text).join(" ");
  const evalRes = evaluateReadingAttempt(attempt, fullText);
  const storyWords = tokenizeNormalizedWords(fullText);
  const spokenTokens = tokenizeNormalizedWords(attempt.transcript);
  const spokenSet = new Set(spokenTokens);

  const uncertaintyReasons: string[] = [];
  if (micUnavailable) {
    uncertaintyReasons.push(
      "Microphone permission or hardware was unavailable, so spoken audio could not be analyzed.",
    );
  } else if (!attempt.audioBlob || attempt.audioBlob.size === 0) {
    uncertaintyReasons.push("No recorded audio waveform was captured in this attempt.");
  }

  const hasTranscript = spokenTokens.length > 0;
  if (!hasTranscript && !micUnavailable) {
    uncertaintyReasons.push(
      "Browser speech-to-text did not return a transcript (offline, non-Chrome browser, or quiet input). Word-by-word checking is uncertain.",
    );
  }

  // Acoustic pronunciation & intonation always carry an honest uncertainty note in local mode (no acoustic phoneme API)
  uncertaintyReasons.push(
    "Acoustic phoneme scoring and intonation pitch analysis run in local transcript/duration mode without a server speech-scoring model.",
  );

  const wordFeedback: SpeakingWordFeedback[] = [];
  let clearTargetCount = 0;
  let mismatchCount = 0;

  for (const entry of targetEntries) {
    const forms = entry.acceptedForms.map((f) => f.toLowerCase().replace(/[^a-z0-9]/g, ""));
    const directHit = forms.some((f) => spokenSet.has(f));
    if (!hasTranscript) {
      wordFeedback.push({
        word: entry.word,
        entryId: entry.id,
        status: "uncertain",
        noteEn: "No speech transcript returned — listen to the model and verify this word by ear.",
        noteAr: "لم يصل نص صوتي من المتصفح — استمع للنطق النموذجي وتأكد من نطقك بنفسك.",
      });
      continue;
    }

    if (directHit) {
      clearTargetCount += 1;
      wordFeedback.push({
        word: entry.word,
        entryId: entry.id,
        status: "clear",
        noteEn: "Recognized clearly in your reading.",
        noteAr: "تم التعرف على الكلمة بوضوح أثناء قراءتك.",
      });
      continue;
    }

    const eqHit = forms.some((f) => {
      const alts = LIKELY_STT_EQUIVALENTS[f];
      return alts ? alts.some((a) => spokenSet.has(a.replace(/[^a-z0-9]/g, ""))) : false;
    });

    if (eqHit) {
      mismatchCount += 1;
      wordFeedback.push({
        word: entry.word,
        entryId: entry.id,
        status: "likely_stt_mismatch",
        noteEn:
          "Likely speech-to-text quirk (e.g., short function word or proper noun heard as a sound-alike).",
        noteAr: "غالباً اختلاف في التفريغ الآلي للكلمة القصيرة أو الاسم، وليس خطأً في نطقك.",
      });
    } else if (evalRes.recognizedRatio !== null && evalRes.recognizedRatio < 0.35) {
      wordFeedback.push({
        word: entry.word,
        entryId: entry.id,
        status: "missed",
        noteEn: "Not detected in this recording — check whether part of the passage was skipped.",
        noteAr: "لم تُلتقط هذه الكلمة في التسجيل — تأكد أنك لم تتجاوز جزءاً من النص.",
      });
    } else {
      wordFeedback.push({
        word: entry.word,
        entryId: entry.id,
        status: "needs_pronunciation",
        noteEn: `Not matched clearly. Practice "${entry.word}" (${entry.ipa}).`,
        noteAr: `لم تُلتقط بوضوح. تدرّب على نطق "${entry.word}" (${entry.ipa}).`,
      });
    }
  }

  const durationRatio =
    evalRes.minRequiredDurationMs > 0
      ? Math.min(1, attempt.durationMs / (evalRes.minRequiredDurationMs / 0.4))
      : 0;
  const completenessPct = Math.round(
    micUnavailable
      ? 0
      : hasTranscript && evalRes.recognizedRatio !== null
        ? Math.min(100, Math.round((evalRes.recognizedRatio * 0.65 + durationRatio * 0.35) * 100))
        : Math.min(100, Math.round(durationRatio * 100)),
  );

  const recognizedPct =
    evalRes.recognizedRatio !== null ? Math.round(evalRes.recognizedRatio * 100) : null;
  const targetMatchPct =
    hasTranscript && targetEntries.length > 0
      ? Math.round(((clearTargetCount + mismatchCount * 0.7) / targetEntries.length) * 100)
      : null;

  const paceScore =
    micUnavailable || attempt.durationMs < 2000
      ? null
      : evalRes.wpm >= 75 && evalRes.wpm <= 165
        ? 88
        : evalRes.wpm >= 50 && evalRes.wpm <= 190
          ? 70
          : 52;

  const fluencyScore =
    micUnavailable || attempt.durationMs < 2000
      ? null
      : recognizedPct !== null
        ? Math.round(recognizedPct * 0.6 + (paceScore ?? 70) * 0.4)
        : Math.round(completenessPct * 0.8);

  const dimensions: SpeakingDimensionResult[] = [
    {
      dimension: "fluency",
      labelEn: "Fluency & Flow",
      labelAr: "الطلاقة وسلاسة القراءة",
      scorePct: fluencyScore,
      status:
        fluencyScore === null
          ? "uncertain"
          : fluencyScore >= 80
            ? "strong"
            : fluencyScore >= 60
              ? "good"
              : "needs_practice",
      noteEn:
        fluencyScore === null
          ? "Uncertain without recorded speech."
          : `Estimated pace ${evalRes.wpm} WPM over ${Math.round(attempt.durationMs / 1000)}s.`,
      noteAr:
        fluencyScore === null
          ? "غير مؤكد لعدم توفر تسجيل صوتي كافٍ."
          : `السرعة المقدّرة ${evalRes.wpm} كلمة/دقيقة خلال ${Math.round(attempt.durationMs / 1000)} ثانية.`,
    },
    {
      dimension: "pronunciation",
      labelEn: "Pronunciation (Acoustic)",
      labelAr: "مخارج الحروف والنطق الصوتي",
      scorePct: null,
      status: "uncertain",
      noteEn:
        "Uncertain: local browser mode checks word recognition only, not true phoneme/accent acoustics. Replay your recording and compare against the model audio.",
      noteAr:
        "غير مؤكد: الوضع المحلي يفحص مطابقة الكلمات النصية فقط ولا يقيس دقة مخارج الحروف صوتياً. أعد سماع تسجيلك وقارنه بالصوت النموذجي.",
    },
    {
      dimension: "reading_accuracy",
      labelEn: "Reading Accuracy",
      labelAr: "دقة قراءة النص",
      scorePct: recognizedPct,
      status:
        recognizedPct === null
          ? "uncertain"
          : recognizedPct >= 75
            ? "strong"
            : recognizedPct >= 50
              ? "good"
              : "needs_practice",
      noteEn:
        recognizedPct === null
          ? "Uncertain: browser speech transcript was unavailable for this take."
          : `${recognizedPct}% of unique passage words matched in the transcript.`,
      noteAr:
        recognizedPct === null
          ? "غير مؤكد: لم يتوفر تفريغ صوتي من المتصفح لهذه المحاولة."
          : `تمت مطابقة ${recognizedPct}% من كلمات النص الفريدة في التفريغ الصوتي.`,
    },
    {
      dimension: "word_recognition",
      labelEn: "Target Words Spoken",
      labelAr: "نطق الكلمات المستهدفة",
      scorePct: targetMatchPct,
      status:
        targetMatchPct === null
          ? "uncertain"
          : targetMatchPct >= 75
            ? "strong"
            : targetMatchPct >= 50
              ? "good"
              : "needs_practice",
      noteEn:
        targetMatchPct === null
          ? "Uncertain without transcript."
          : `${clearTargetCount}/${targetEntries.length} target words detected cleanly${
              mismatchCount > 0 ? ` (${mismatchCount} likely STT sound-alikes)` : ""
            }.`,
      noteAr:
        targetMatchPct === null
          ? "غير مؤكد لعدم توفر تفريغ نصي."
          : `تم التقاط ${clearTargetCount} من أصل ${targetEntries.length} كلمة مستهدفة بوضوح.`,
    },
    {
      dimension: "intonation_rhythm",
      labelEn: "Intonation & Rhythm",
      labelAr: "النبرة والإيقاع",
      scorePct: null,
      status: "uncertain",
      noteEn:
        "Uncertain: prosody and sentence stress require a server acoustic model not active in local dev mode.",
      noteAr: "غير مؤكد: تحليل النبرة والضغط الصوتي يتطلب نموذج ذكاء اصطناعي غير مفعّل محلياً.",
    },
    {
      dimension: "completeness",
      labelEn: "Passage Completeness",
      labelAr: "اكتمال قراءة النص",
      scorePct: micUnavailable ? null : completenessPct,
      status: micUnavailable
        ? "uncertain"
        : completenessPct >= 80
          ? "strong"
          : completenessPct >= 55
            ? "good"
            : "needs_practice",
      noteEn: micUnavailable
        ? "Microphone unavailable."
        : `Captured ${Math.round(attempt.durationMs / 1000)}s against ${storyWords.length}-word passage.`,
      noteAr: micUnavailable
        ? "الميكروفون غير متاح."
        : `تم تسجيل ${Math.round(attempt.durationMs / 1000)} ثانية لنص مكوّن من ${storyWords.length} كلمة.`,
    },
    {
      dimension: "confidence_clarity",
      labelEn: "Audio Capture Clarity",
      labelAr: "وضوح التسجيل والاسترسال",
      scorePct: micUnavailable || !evalRes.durationOk ? (micUnavailable ? null : 55) : 85,
      status: micUnavailable ? "uncertain" : evalRes.durationOk ? "strong" : "needs_practice",
      noteEn: micUnavailable
        ? "No microphone signal captured."
        : evalRes.durationOk
          ? "Clean audio recording saved locally for your playback."
          : "Recording was brief or cut off early; try a steady full read-through.",
      noteAr: micUnavailable
        ? "لم يُلتقط أي إشارة من الميكروفون."
        : evalRes.durationOk
          ? "تم حفظ تسجيل صوتي واضح محلياً لإعادة الاستماع."
          : "كان التسجيل قصيراً جداً؛ جرّب قراءة النص كاملاً بوتيرة ثابتة.",
    },
    {
      dimension: "pace_pauses",
      labelEn: "Reading Pace",
      labelAr: "سرعة القراءة والوقفات",
      scorePct: paceScore,
      status:
        paceScore === null
          ? "uncertain"
          : paceScore >= 80
            ? "strong"
            : paceScore >= 65
              ? "good"
              : "needs_practice",
      noteEn:
        paceScore === null
          ? "Pace could not be measured reliably."
          : `${evalRes.wpm} WPM (ideal A1 target: 85–145 WPM with short pauses at periods).`,
      noteAr:
        paceScore === null
          ? "تعذر قياس السرعة بدقة."
          : `${evalRes.wpm} كلمة/دقيقة (المعدل المريح للمستوى التأسيسي 85–145 مع وقفة قصيرة عند النقطة).`,
    },
  ];

  const numericScores = dimensions
    .map((d) => d.scorePct)
    .filter((v): v is number => typeof v === "number");
  const overallScorePct =
    numericScores.length > 0
      ? Math.round(numericScores.reduce((acc, v) => acc + v, 0) / numericScores.length)
      : null;

  const summaryEn = micUnavailable
    ? "Microphone was unavailable, so speaking evaluation stayed marked as uncertain. You can listen to the passage and continue safely."
    : hasTranscript
      ? `Read ${storyWords.length} words in ${Math.round(attempt.durationMs / 1000)}s (${evalRes.wpm} WPM). Acoustic pronunciation remains uncertain in local mode; replay your audio to self-check.`
      : `Saved ${Math.round(attempt.durationMs / 1000)}s of recorded audio, though browser speech-to-text returned no transcript. Replay your recording against the model voice.`;

  const summaryAr = micUnavailable
    ? "الميكروفون غير متاح حالياً، لذا بقي التقييم الصوتي بحالة غير مؤكد. يمكنك الاستماع للنص والمتابعة بأمان."
    : hasTranscript
      ? `قرأت النص (${storyWords.length} كلمة) خلال ${Math.round(attempt.durationMs / 1000)} ثانية (${evalRes.wpm} كلمة/دقيقة). دقة مخارج الحروف غير مؤكدة في الوضع المحلي؛ استمع لتسجيلك للمقارنة.`
      : `تم حفظ تسجيل صوتي مدته ${Math.round(attempt.durationMs / 1000)} ثانية، لكن تفريغ المتصفح لم يُرجع نصاً. أعد سماع تسجيلك مع الصوت النموذجي.`;

  return {
    attemptId: `spk-${Date.now()}`,
    attemptedAt: attempt.startedAt,
    durationMs: attempt.durationMs,
    hasAudio: Boolean(attempt.audioBlob && attempt.audioBlob.size > 0),
    micUnavailable,
    transcript: attempt.transcript,
    wpm: evalRes.wpm,
    completenessPct,
    recognizedRatio: evalRes.recognizedRatio,
    overallScorePct,
    uncertaintyReasons,
    dimensions,
    wordFeedback,
    summaryEn,
    summaryAr,
    attemptDecision: "pending",
  };
}

export function buildVocabStageReport(
  run: VocabStageRunState,
  reading: ConnectedReadingArtifact,
): VocabStageReport {
  const entries = getOxfordA1EntriesByIds(run.entryIds);
  const wordsCompletedCount = entries.filter((e) => run.wordStudyById[e.id]?.completed).length;

  const waSubs = Object.values(run.writingASubmissions);
  const wbSubs = Object.values(run.writingBSubmissions);

  const avg = (nums: number[]): number =>
    nums.length === 0 ? 0 : Math.round(nums.reduce((a, b) => a + b, 0) / nums.length);

  const writingAScorePct = avg(waSubs.map((s) => s.scorePct));
  const writingBScorePct = avg(wbSubs.map((s) => s.scorePct));

  const latestSpeaking =
    run.speakingAttempts.find((a) => a.attemptDecision === "kept") ??
    run.speakingAttempts[run.speakingAttempts.length - 1] ??
    null;
  const speakingScorePct = latestSpeaking?.overallScorePct ?? null;

  const strengthsEn: string[] = [];
  const strengthsAr: string[] = [];
  const difficultiesEn: string[] = [];
  const difficultiesAr: string[] = [];
  const reviewSet = new Set<string>(run.assessmentNeedsReviewEntryIds ?? []);

  if (wordsCompletedCount === entries.length) {
    strengthsEn.push(`Studied all ${entries.length} target Oxford A1 words.`);
    strengthsAr.push(`درست جميع الكلمات المستهدفة (${entries.length} كلمة).`);
  } else {
    difficultiesEn.push(
      `Only ${wordsCompletedCount} of ${entries.length} words were marked fully practiced.`,
    );
    difficultiesAr.push(
      `تم إتمام التدريب على ${wordsCompletedCount} من أصل ${entries.length} كلمة فقط.`,
    );
  }

  for (const entry of entries) {
    const study = run.wordStudyById[entry.id];
    if (!study?.typedCompleted) {
      reviewSet.add(entry.id);
    }
  }

  if ((run.pickWordsHistory?.length ?? 0) > 0) {
    strengthsEn.push(
      `Completed ${run.pickWordsHistory.length} extra Pick Words practice ${
        run.pickWordsHistory.length === 1 ? "round" : "rounds"
      }.`,
    );
    strengthsAr.push(`أتممت ${run.pickWordsHistory.length} جولة تدريب إضافية عبر اختيار الكلمات.`);
  }

  if (typeof run.assessmentScorePct === "number") {
    if (run.assessmentScorePct >= 75) {
      strengthsEn.push(`Passed final mastery assessment (${run.assessmentScorePct}%).`);
      strengthsAr.push(`اجتزت التقييم النهائي بنسبة ${run.assessmentScorePct}%.`);
    } else {
      difficultiesEn.push(
        `Review missed assessment items (${run.assessmentScorePct}% on final check).`,
      );
      difficultiesAr.push(
        `راجع الكلمات التي احتاجت تصحيحاً في التقييم النهائي (${run.assessmentScorePct}%).`,
      );
    }
  }

  if (writingAScorePct >= 75) {
    strengthsEn.push(`Strong reading comprehension in Writing A (${writingAScorePct}%).`);
    strengthsAr.push(`فهم قوي لنص القراءة في نشاط الكتابة أ (${writingAScorePct}%).`);
  } else if (waSubs.length > 0) {
    difficultiesEn.push(`Writing A needs clearer passage details (${writingAScorePct}%).`);
    difficultiesAr.push(`يحتاج نشاط الكتابة أ إلى ربط أدق بتفاصيل القراءة (${writingAScorePct}%).`);
  }

  if (writingBScorePct >= 75) {
    strengthsEn.push(
      `Used target words and collocations accurately in Writing B (${writingBScorePct}%).`,
    );
    strengthsAr.push(`توظيف دقيق للكلمات والمتلازمات في نشاط الكتابة ب (${writingBScorePct}%).`);
  } else if (wbSubs.length > 0) {
    difficultiesEn.push(
      `Practice building original sentences with target collocations in Writing B (${writingBScorePct}%).`,
    );
    difficultiesAr.push(
      `تدرّب أكثر على بناء جمل أصلية بالمتلازمات اللفظية في الكتابة ب (${writingBScorePct}%).`,
    );
  }

  // Flag missing target words from Writing B or speaking
  for (const sub of [...waSubs, ...wbSubs]) {
    for (const missingWord of sub.missingTargetWords) {
      const found = entries.find((e) => e.word.toLowerCase() === missingWord.toLowerCase());
      if (found) reviewSet.add(found.id);
    }
  }

  if (latestSpeaking) {
    if (latestSpeaking.micUnavailable || latestSpeaking.overallScorePct === null) {
      difficultiesEn.push(
        "Speaking analysis could not measure audio (microphone/transcript unavailable — marked uncertain).",
      );
      difficultiesAr.push(
        "تعذر قياس القراءة الصوتية بسبب عدم توفر الميكروفون أو التفريغ (بقي بحالة غير مؤكد).",
      );
    } else if (latestSpeaking.overallScorePct >= 75) {
      strengthsEn.push(
        `Confident read-aloud flow (${latestSpeaking.wpm} WPM, ${latestSpeaking.overallScorePct}%).`,
      );
      strengthsAr.push(
        `قراءة صوتية واثقة (${latestSpeaking.wpm} كلمة/دقيقة، ${latestSpeaking.overallScorePct}%).`,
      );
    } else {
      difficultiesEn.push(`Keep reading aloud for smoother pacing (${latestSpeaking.wpm} WPM).`);
      difficultiesAr.push(
        `واصل القراءة بصوت عالٍ لتحسين الانسيابية (${latestSpeaking.wpm} كلمة/دقيقة).`,
      );
    }

    for (const wf of latestSpeaking.wordFeedback) {
      if (wf.status === "needs_pronunciation" || wf.status === "missed") {
        if (wf.entryId) reviewSet.add(wf.entryId);
      }
    }
  }

  const needsReviewEntryIds = [...reviewSet].slice(0, 12);
  const completedCountAfter = new Set([...run.entryIds]).size;
  const remainingNoteEn =
    run.endOrder < 50
      ? `Continue to the next sequential group starting at word #${run.endOrder + 1}.`
      : "All 50 A1 starter words studied! Revise any flagged words or start a full 50-word review.";
  const remainingNoteAr =
    run.endOrder < 50
      ? `انتقل إلى المجموعة التالية بدءاً من الكلمة رقم #${run.endOrder + 1}.`
      : "أنهيت الكلمات الخمسين التأسيسية! راجع الكلمات المؤشر عليها أو أعد اختبار المجموعة الكاملة.";

  return {
    reportId: `vrep-${run.runId}`,
    runId: run.runId,
    cefr: run.cefr,
    mode: run.mode,
    startOrder: run.startOrder,
    endOrder: run.endOrder,
    wordCount: completedCountAfter,
    completedAt: new Date().toISOString(),
    wordsCompletedCount,
    wordsTotalCount: entries.length,
    readingWordCount: reading.wordCount,
    readingCoveragePct:
      entries.length > 0
        ? Math.round((reading.coveredEntryIds.length / entries.length) * 100)
        : 100,
    writingAScorePct,
    writingBScorePct,
    speakingScorePct,
    roundsCompleted: Math.max(1, run.roundNumber ?? 1),
    assessmentScorePct: run.assessmentScorePct ?? null,
    practicedPickWordsCount: (run.sessionPracticedWords ?? []).length,
    strengthsEn,
    strengthsAr,
    difficultiesEn,
    difficultiesAr,
    needsReviewEntryIds,
    nextStepEn: remainingNoteEn,
    nextStepAr: remainingNoteAr,
  };
}
