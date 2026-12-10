import { z } from "zod";

export const vocabCefrLevelSchema = z.enum(["A1", "A2", "B1", "B2"]);
export type VocabCefrLevel = z.infer<typeof vocabCefrLevelSchema>;

export const vocabGroupSizeSchema = z.number().int().min(1).max(1000).default(10);
export type VocabGroupSize = z.infer<typeof vocabGroupSizeSchema>;

export const oxfordCollocationSchema = z.object({
  phrase: z.string().min(1),
  arabic: z.string().min(1),
  exampleEn: z.string().min(1),
  exampleAr: z.string().min(1),
});
export type OxfordCollocation = z.infer<typeof oxfordCollocationSchema>;

export const oxfordExampleSchema = z.object({
  en: z.string().min(1),
  ar: z.string().min(1),
});
export type OxfordExample = z.infer<typeof oxfordExampleSchema>;

export const oxfordVocabularyEntrySchema = z.object({
  id: z.string().min(1),
  order: z.number().int().positive(),
  cefr: vocabCefrLevelSchema,
  word: z.string().min(1),
  arabicTranslation: z.string().min(1),
  partOfSpeech: z.string().min(1),
  definitionEn: z.string().min(1),
  explanationAr: z.string().min(1),
  ipa: z.string().min(1),
  pronunciationGuide: z.string().min(1),
  acceptedForms: z.array(z.string().min(1)).min(1),
  collocations: z.array(oxfordCollocationSchema).min(2).max(4),
  examples: z.array(oxfordExampleSchema).length(5),
});
export type OxfordVocabularyEntry = z.infer<typeof oxfordVocabularyEntrySchema>;

export const connectedReadingParagraphSchema = z.object({
  id: z.string().min(1),
  text: z.string().min(1),
  arabic: z.string().min(1),
});
export type ConnectedReadingParagraph = z.infer<typeof connectedReadingParagraphSchema>;

export const connectedReadingArtifactSchema = z.object({
  cacheKey: z.string().min(1),
  cefr: vocabCefrLevelSchema,
  startOrder: z.number().int().positive(),
  endOrder: z.number().int().positive(),
  wordCount: z.number().int().positive(),
  titleEn: z.string().min(1),
  titleAr: z.string().min(1),
  paragraphs: z.array(connectedReadingParagraphSchema).min(1),
  coveredEntryIds: z.array(z.string().min(1)),
  usedWords: z.array(z.string().min(1)),
});
export type ConnectedReadingArtifact = z.infer<typeof connectedReadingArtifactSchema>;

export const writingActivityModeSchema = z.enum(["text_based", "vocabulary_based"]);
export type WritingActivityMode = z.infer<typeof writingActivityModeSchema>;

export const writingExerciseKindSchema = z.enum([
  "text_sentence",
  "text_guided",
  "text_comprehension",
  "text_completion",
  "text_independent",
  "vocab_collocation_fill",
  "vocab_sentence_build",
  "vocab_collocation_sentence",
  "vocab_connected_paragraph",
]);
export type WritingExerciseKind = z.infer<typeof writingExerciseKindSchema>;

export const writingExerciseItemSchema = z.object({
  id: z.string().min(1),
  activity: writingActivityModeSchema,
  kind: writingExerciseKindSchema,
  titleEn: z.string().min(1),
  titleAr: z.string().min(1),
  instructionEn: z.string().min(1),
  instructionAr: z.string().min(1),
  promptEn: z.string().min(1),
  promptAr: z.string().min(1),
  targetEntryIds: z.array(z.string().min(1)).default([]),
  targetWords: z.array(z.string().min(1)).default([]),
  targetCollocations: z.array(z.string().min(1)).default([]),
  hintEn: z.string().default(""),
  hintAr: z.string().default(""),
  minWords: z.number().int().positive().default(4),
  modelAnswerEn: z.string().min(1),
  modelAnswerAr: z.string().min(1),
  keyConcepts: z.array(z.string()).default([]),
});
export type WritingExerciseItem = z.infer<typeof writingExerciseItemSchema>;

export const writingItemSubmissionSchema = z.object({
  itemId: z.string().min(1),
  activity: writingActivityModeSchema,
  userText: z.string(),
  scorePct: z.number().min(0).max(100),
  passed: z.boolean(),
  matchedTargetWords: z.array(z.string()).default([]),
  missingTargetWords: z.array(z.string()).default([]),
  strengthsEn: z.array(z.string()).default([]),
  strengthsAr: z.array(z.string()).default([]),
  issuesEn: z.array(z.string()).default([]),
  issuesAr: z.array(z.string()).default([]),
  correctedExampleEn: z.string().min(1),
  correctedExampleAr: z.string().min(1),
  updatedAt: z.string(),
});
export type WritingItemSubmission = z.infer<typeof writingItemSubmissionSchema>;

export const speakingDimensionKeySchema = z.enum([
  "fluency",
  "pronunciation",
  "reading_accuracy",
  "word_recognition",
  "intonation_rhythm",
  "completeness",
  "confidence_clarity",
  "pace_pauses",
]);
export type SpeakingDimensionKey = z.infer<typeof speakingDimensionKeySchema>;

export const speakingDimensionStatusSchema = z.enum([
  "strong",
  "good",
  "needs_practice",
  "uncertain",
]);
export type SpeakingDimensionStatus = z.infer<typeof speakingDimensionStatusSchema>;

export const speakingDimensionResultSchema = z.object({
  dimension: speakingDimensionKeySchema,
  labelEn: z.string().min(1),
  labelAr: z.string().min(1),
  scorePct: z.number().min(0).max(100).nullable(),
  status: speakingDimensionStatusSchema,
  noteEn: z.string().min(1),
  noteAr: z.string().min(1),
});
export type SpeakingDimensionResult = z.infer<typeof speakingDimensionResultSchema>;

export const speakingWordFeedbackStatusSchema = z.enum([
  "clear",
  "likely_stt_mismatch",
  "needs_pronunciation",
  "missed",
  "uncertain",
]);
export type SpeakingWordFeedbackStatus = z.infer<typeof speakingWordFeedbackStatusSchema>;

export const speakingWordFeedbackSchema = z.object({
  word: z.string().min(1),
  entryId: z.string().nullable().default(null),
  status: speakingWordFeedbackStatusSchema,
  noteEn: z.string().min(1),
  noteAr: z.string().min(1),
});
export type SpeakingWordFeedback = z.infer<typeof speakingWordFeedbackSchema>;

export const speakingStageAttemptSchema = z.object({
  attemptId: z.string().min(1),
  attemptedAt: z.string(),
  durationMs: z.number().nonnegative(),
  hasAudio: z.boolean(),
  micUnavailable: z.boolean(),
  transcript: z.string(),
  wpm: z.number().nonnegative(),
  completenessPct: z.number().min(0).max(100),
  recognizedRatio: z.number().min(0).max(1).nullable(),
  overallScorePct: z.number().min(0).max(100).nullable(),
  uncertaintyReasons: z.array(z.string()).default([]),
  dimensions: z.array(speakingDimensionResultSchema),
  wordFeedback: z.array(speakingWordFeedbackSchema),
  summaryEn: z.string().min(1),
  summaryAr: z.string().min(1),
  attemptDecision: z.enum(["pending", "kept", "redo_requested"]).default("pending"),
});
export type SpeakingStageAttempt = z.infer<typeof speakingStageAttemptSchema>;

export const vocabStageStepSchema = z.enum([
  "words",
  "reading",
  "writing_a",
  "writing_b",
  "speaking",
  "pick_words",
  "assessment",
  "report",
]);
export type VocabStageStep = z.infer<typeof vocabStageStepSchema>;

export const pickWordsRoundHistorySchema = z.object({
  round: z.number().int().positive(),
  words: z.array(z.string()),
  readingCacheKey: z.string().min(1),
  createdAt: z.string(),
});
export type PickWordsRoundHistory = z.infer<typeof pickWordsRoundHistorySchema>;

export const vocabAssessmentItemKindSchema = z.enum([
  "meaning_mcq",
  "example_cloze",
  "collocation_mcq",
]);
export type VocabAssessmentItemKind = z.infer<typeof vocabAssessmentItemKindSchema>;

export const vocabAssessmentItemSchema = z.object({
  id: z.string().min(1),
  entryId: z.string().min(1),
  word: z.string().min(1),
  kind: vocabAssessmentItemKindSchema,
  promptEn: z.string().min(1),
  promptAr: z.string().min(1),
  contextSentenceEn: z.string().optional(),
  options: z.array(z.string().min(1)).min(2).max(4),
  correctIndex: z.number().int().nonnegative(),
  explanationEn: z.string().min(1),
  explanationAr: z.string().min(1),
});
export type VocabAssessmentItem = z.infer<typeof vocabAssessmentItemSchema>;

export const wordStudyStatusSchema = z.object({
  listened: z.boolean().default(false),
  spokenChecked: z.boolean().default(false),
  spokenTranscript: z.string().optional(),
  typedCompleted: z.boolean().default(false),
  completed: z.boolean().default(false),
});
export type WordStudyStatus = z.infer<typeof wordStudyStatusSchema>;

export const vocabStageRunStateSchema = z.object({
  runId: z.string().min(1),
  cefr: vocabCefrLevelSchema.default("A1"),
  mode: z.enum(["sequential", "revision"]).default("sequential"),
  groupSize: vocabGroupSizeSchema.default(10),
  startOrder: z.number().int().positive(),
  endOrder: z.number().int().positive(),
  entryIds: z.array(z.string().min(1)).min(1),
  currentStep: vocabStageStepSchema.default("words"),
  currentWordIdx: z.number().int().nonnegative().default(0),
  wordStudyById: z.record(z.string(), wordStudyStatusSchema).default({}),
  readingCacheKey: z.string().min(1),
  readingListened: z.boolean().default(false),
  readingCompleted: z.boolean().default(false),
  readingTextSizeLevel: z.number().int().min(1).max(15).default(5),
  writingASubmissions: z.record(z.string(), writingItemSubmissionSchema).default({}),
  writingADrafts: z.record(z.string(), z.string()).default({}),
  writingASentenceIdx: z.number().int().nonnegative().default(0),
  writingACompleted: z.boolean().default(false),
  writingBSubmissions: z.record(z.string(), writingItemSubmissionSchema).default({}),
  writingBDrafts: z.record(z.string(), z.string()).default({}),
  writingBCompleted: z.boolean().default(false),
  speakingAttempts: z.array(speakingStageAttemptSchema).default([]),
  speakingCompleted: z.boolean().default(false),
  roundNumber: z.number().int().positive().default(1),
  roundReadingsByNumber: z.record(z.string(), connectedReadingArtifactSchema).default({}),
  roundTargetWords: z.array(z.string()).default([]),
  pickWordsSelected: z.array(z.string()).default([]),
  pickWordsHaloActive: z.boolean().default(false),
  sessionPracticedWords: z.array(z.string()).default([]),
  pickWordsHistory: z.array(pickWordsRoundHistorySchema).default([]),
  assessmentAnswers: z.record(z.string(), z.number().int().nonnegative()).default({}),
  assessmentSubmitted: z.boolean().default(false),
  assessmentScorePct: z.number().min(0).max(100).nullable().default(null),
  assessmentNeedsReviewEntryIds: z.array(z.string()).default([]),
  masteryConfirmedAt: z.string().nullable().default(null),
  startedAt: z.string(),
  updatedAt: z.string(),
  completedAt: z.string().nullable().default(null),
});
export type VocabStageRunState = z.infer<typeof vocabStageRunStateSchema>;

export const vocabStageReportSchema = z.object({
  reportId: z.string().min(1),
  runId: z.string().min(1),
  cefr: vocabCefrLevelSchema,
  mode: z.enum(["sequential", "revision"]),
  startOrder: z.number().int().positive(),
  endOrder: z.number().int().positive(),
  wordCount: z.number().int().positive(),
  completedAt: z.string(),
  wordsCompletedCount: z.number().int().nonnegative(),
  wordsTotalCount: z.number().int().positive(),
  readingWordCount: z.number().int().nonnegative(),
  readingCoveragePct: z.number().min(0).max(100),
  writingAScorePct: z.number().min(0).max(100),
  writingBScorePct: z.number().min(0).max(100),
  speakingScorePct: z.number().min(0).max(100).nullable(),
  roundsCompleted: z.number().int().positive().default(1),
  assessmentScorePct: z.number().min(0).max(100).nullable().default(null),
  practicedPickWordsCount: z.number().int().nonnegative().default(0),
  strengthsEn: z.array(z.string()),
  strengthsAr: z.array(z.string()),
  difficultiesEn: z.array(z.string()),
  difficultiesAr: z.array(z.string()),
  needsReviewEntryIds: z.array(z.string()),
  nextStepEn: z.string(),
  nextStepAr: z.string(),
});
export type VocabStageReport = z.infer<typeof vocabStageReportSchema>;

export const vocabStageStoreSliceSchema = z.object({
  selectedCefr: vocabCefrLevelSchema.default("A1"),
  selectedGroupSize: vocabGroupSizeSchema.default(10),
  nextCursorOrder: z.number().int().positive().default(1),
  completedEntryIds: z.array(z.string()).default([]),
  knownByLevel: z.record(z.string(), z.array(z.string())).default({}),
  completedByLevel: z.record(z.string(), z.array(z.string())).default({}),
  placementDoneByLevel: z.record(z.string(), z.boolean()).default({}),
  placementCursorByLevel: z.record(z.string(), z.number().int().nonnegative()).default({}),
  cachedReadings: z.record(z.string(), connectedReadingArtifactSchema).default({}),
  activeRun: vocabStageRunStateSchema.nullable().default(null),
  reports: z.array(vocabStageReportSchema).default([]),
});
export type VocabStageStoreSlice = z.infer<typeof vocabStageStoreSliceSchema>;

export function createDefaultVocabStageSlice(): VocabStageStoreSlice {
  return {
    selectedCefr: "A1",
    selectedGroupSize: 10,
    nextCursorOrder: 1,
    completedEntryIds: [],
    knownByLevel: {},
    completedByLevel: {},
    placementDoneByLevel: {},
    placementCursorByLevel: {},
    cachedReadings: {},
    activeRun: null,
    reports: [],
  };
}
