import { useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState } from "react";
import { getOxfordA1EntriesByIds } from "@/content/simple/vocab/oxford-a1-first-50";
import { buildPickWordsCustomReading } from "@/content/simple/vocab/oxford-a1-readings";
import {
  buildUnifiedWritingBItem,
  buildVocabAssessmentItems,
  buildVocabStageReport,
  evaluateWritingSubmission,
  getOrBuildReadingArtifact,
  getSessionPracticedWordSet,
  gradeVocabAssessment,
  splitReadingIntoSentences,
  type ReadingSentenceItem,
} from "@/lib/simple/vocab-stage/engine";
import { useSimpleStoreSelector } from "@/lib/simple/store/useSimpleStore";
import type {
  OxfordVocabularyEntry,
  SpeakingStageAttempt,
  VocabStageReport,
  VocabStageRunState,
  VocabStageStep,
  VocabStageStoreSlice,
  WordStudyStatus,
} from "@/lib/simple/vocab-stage/schemas";
import { UI_STRINGS, pickUi, type UiLang } from "@/content/simple/ui-strings";
import { audioManager } from "@/lib/simple/audio/audio-manager";
import { STEP2_SPEED_PRESETS, normalizePlaybackRate } from "@/lib/simple/subtitle-timing";
import { evaluatePageArrowKey } from "@/lib/simple/navigator-state";
import { useSessionTimerController, useSessionTimerStatus } from "@/lib/simple/session-timer";
import {
  enterFullscreenSafely,
  exitFullscreenSafely,
  requestScreenWakeLock,
  type WakeLockController,
} from "@/lib/simple/fullscreen";
import { SimpleConfirmDialog } from "@/components/simple/SimpleConfirmDialog";
import {
  SessionWorkspaceProvider,
  createSessionFooterStore,
} from "@/components/simple/SessionWorkspaceContext";
import { StageRoot } from "@/components/simple/stage/StageRoot";
import { StageHeader } from "@/components/simple/stage/StageHeader";
import { StageBody } from "@/components/simple/stage/StageBody";
import { StageFooter } from "@/components/simple/stage/StageFooter";
import { SpeedPopoverControl } from "@/components/simple/stage/SpeedPopoverControl";
import { PickWordsTextSizeControl } from "@/components/simple/stage/PickWordsTextSizeControl";
import { VocabStepWords } from "@/components/simple/vocab-stage/VocabStepWords";
import { VocabStepReading } from "@/components/simple/vocab-stage/VocabStepReading";
import { VocabStepWritingA } from "@/components/simple/vocab-stage/VocabStepWritingA";
import { VocabStepWriting } from "@/components/simple/vocab-stage/VocabStepWriting";
import { VocabStepSpeaking } from "@/components/simple/vocab-stage/VocabStepSpeaking";
import { VocabStepPickWords } from "@/components/simple/vocab-stage/VocabStepPickWords";
import { VocabStepAssessment } from "@/components/simple/vocab-stage/VocabStepAssessment";
import { VocabStepReport } from "@/components/simple/vocab-stage/VocabStepReport";
import type { MotionSetting } from "@/lib/simple/schemas";

const STEP_ORDER: readonly VocabStageStep[] = [
  "words",
  "reading",
  "writing_a",
  "writing_b",
  "speaking",
  "pick_words",
  "assessment",
  "report",
];

interface VocabStageWorkspaceProps {
  vocabStage: VocabStageStoreSlice;
  run: VocabStageRunState;
  lang: UiLang;
  motion: MotionSetting;
  audioSpeed: number;
  fullscreenSessions?: boolean;
  dailyGoalMinutes?: number;
  onChangeLang: (lang: UiLang) => void;
  onSaveSlice: (updater: (prev: VocabStageStoreSlice) => VocabStageStoreSlice) => void;
  onSyncStudiedWord?: (entry: OxfordVocabularyEntry) => void;
  onStartNextGroup: () => void;
  onFinishReport?: () => void;
  onExit: () => void;
}

export function VocabStageWorkspace({
  vocabStage,
  run,
  lang,
  motion,
  audioSpeed,
  fullscreenSessions = false,
  dailyGoalMinutes = 20,
  onSaveSlice,
  onSyncStudiedWord,
  onFinishReport,
  onExit,
}: VocabStageWorkspaceProps) {
  const [wordsArabicEnabled, setWordsArabicEnabled] = useState(true);
  const [showArabicHelp, setShowArabicHelp] = useState(false);
  const [typingInProgress, setTypingInProgress] = useState(false);
  const [sessionAudioSpeed, setSessionAudioSpeed] = useState<number>(() =>
    normalizePlaybackRate(audioSpeed),
  );
  const [isFullscreenActive, setIsFullscreenActive] = useState(false);
  const [confirmRestartOpen, setConfirmRestartOpen] = useState(false);
  const [confirmBackOpen, setConfirmBackOpen] = useState(false);
  const [stepBannerVisible, setStepBannerVisible] = useState(false);
  const [stepResetNonce, setStepResetNonce] = useState(0);

  const containerRef = useRef<HTMLDivElement | null>(null);
  const wakeLockRef = useRef<WakeLockController | null>(null);
  const stepBannerTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const prevStepRef = useRef<VocabStageStep>(run.currentStep);
  const lastArrowAtRef = useRef(0);
  const mountedRef = useRef(true);

  const prevAudioSpeedPropRef = useRef(audioSpeed);
  useEffect(() => {
    if (prevAudioSpeedPropRef.current !== audioSpeed) {
      prevAudioSpeedPropRef.current = audioSpeed;
      setSessionAudioSpeed(normalizePlaybackRate(audioSpeed));
    }
  }, [audioSpeed]);

  const totalPlannedSec = Math.max(120, Math.round(dailyGoalMinutes * 60));
  const timerController = useSessionTimerController(totalPlannedSec, 0);
  const timerStatus = useSessionTimerStatus(timerController);

  const footerStore = useMemo(() => createSessionFooterStore(), []);
  const workspaceContextValue = useMemo(
    () => ({ setFooterState: footerStore.setFooterState }),
    [footerStore],
  );

  useEffect(() => {
    mountedRef.current = true;
    return () => {
      mountedRef.current = false;
      audioManager.stop();
      if (stepBannerTimerRef.current !== null) {
        clearTimeout(stepBannerTimerRef.current);
        stepBannerTimerRef.current = null;
      }
    };
  }, []);

  // Sync browser fullscreen state listener
  useEffect(() => {
    if (typeof document === "undefined") return;
    const onFsChange = () => {
      setIsFullscreenActive(Boolean(document.fullscreenElement));
    };
    document.addEventListener("fullscreenchange", onFsChange);
    return () => document.removeEventListener("fullscreenchange", onFsChange);
  }, []);

  // Optional auto-fullscreen + wake lock matching StageSessionPage
  useEffect(() => {
    if (!fullscreenSessions) return;
    let active = true;
    void enterFullscreenSafely(containerRef.current).then((mode) => {
      if (!active) return;
      if (mode === "native" || mode === "ios_overlay") {
        setIsFullscreenActive(true);
      }
    });
    void requestScreenWakeLock().then((ctrl) => {
      if (active) wakeLockRef.current = ctrl;
    });
    return () => {
      active = false;
      void exitFullscreenSafely();
      void wakeLockRef.current?.release();
    };
  }, [fullscreenSessions]);

  // Browser back button confirmation matching StageSessionPage
  useEffect(() => {
    if (typeof window === "undefined") return;
    window.history.pushState({ dhVocabGuard: true }, "");
    const onPopState = () => {
      setConfirmBackOpen(true);
      window.history.pushState({ dhVocabGuard: true }, "");
    };
    window.addEventListener("popstate", onPopState);
    return () => window.removeEventListener("popstate", onPopState);
  }, []);

  // Stop speech when session pauses
  useEffect(() => {
    if (timerStatus.paused) {
      audioManager.stop();
    }
  }, [timerStatus.paused]);

  // Brief step transition toast pill matching StageSessionPage
  useEffect(() => {
    if (prevStepRef.current === run.currentStep) return;
    prevStepRef.current = run.currentStep;
    setTypingInProgress(false);
    setStepBannerVisible(true);
    if (stepBannerTimerRef.current !== null) {
      clearTimeout(stepBannerTimerRef.current);
    }
    stepBannerTimerRef.current = setTimeout(() => {
      stepBannerTimerRef.current = null;
      if (mountedRef.current) setStepBannerVisible(false);
    }, 650);
  }, [run.currentStep]);

  const pickWordsLayout = useSimpleStoreSelector((s) => s.settings.pickWordsLayout ?? "pages");
  const entries = useMemo(() => getOxfordA1EntriesByIds(run.entryIds), [run.entryIds]);
  const { reading: baseReading } = useMemo(
    () => getOrBuildReadingArtifact(vocabStage, entries),
    [vocabStage, entries],
  );
  const reading = useMemo(() => {
    const byRound = run.roundReadingsByNumber?.[String(run.roundNumber ?? 1)];
    if (byRound) return byRound;
    const cached = vocabStage.cachedReadings?.[run.readingCacheKey];
    if (cached) return cached;
    return baseReading;
  }, [
    baseReading,
    run.readingCacheKey,
    run.roundNumber,
    run.roundReadingsByNumber,
    vocabStage.cachedReadings,
  ]);
  const practicedWordsSet = useMemo(() => getSessionPracticedWordSet(run, entries), [entries, run]);
  const assessmentItems = useMemo(
    () => buildVocabAssessmentItems(entries, run.sessionPracticedWords),
    [entries, run.sessionPracticedWords],
  );
  const writingASentences = useMemo(() => splitReadingIntoSentences(reading), [reading]);
  const writingBItem = useMemo(
    () =>
      buildUnifiedWritingBItem(
        entries,
        reading.cacheKey,
        (run.roundNumber ?? 1) > 1 ? run.roundTargetWords : undefined,
      ),
    [entries, reading.cacheKey, run.roundNumber, run.roundTargetWords],
  );
  const safeSentenceIdx = Math.max(
    0,
    Math.min(Math.max(0, writingASentences.length - 1), run.writingASentenceIdx ?? 0),
  );
  const completedSentenceIds = useMemo(
    () => new Set(Object.keys(run.writingASubmissions)),
    [run.writingASubmissions],
  );

  const patchRun = useCallback(
    (patch: Partial<VocabStageRunState> | ((r: VocabStageRunState) => VocabStageRunState)) => {
      onSaveSlice((prev) => {
        const cur = prev.activeRun ?? run;
        const nextRunBase = typeof patch === "function" ? patch(cur) : { ...cur, ...patch };
        return {
          ...prev,
          activeRun: {
            ...nextRunBase,
            updatedAt: new Date().toISOString(),
          },
        };
      });
    },
    [onSaveSlice, run],
  );

  // Sync currently studied word into My Words so "Saved to My Words" reflects real persisted storage
  const currentStudiedEntry =
    run.currentStep === "words"
      ? entries[Math.max(0, Math.min(entries.length - 1, run.currentWordIdx))]
      : undefined;
  useEffect(() => {
    if (currentStudiedEntry && onSyncStudiedWord) {
      onSyncStudiedWord(currentStudiedEntry);
    }
  }, [currentStudiedEntry, onSyncStudiedWord]);

  const handleUpdateWordStudy = useCallback(
    (entryId: string, studyPatch: Partial<WordStudyStatus>) => {
      patchRun((cur) => {
        const existing = cur.wordStudyById[entryId] ?? {
          listened: false,
          spokenChecked: false,
          typedCompleted: false,
          completed: false,
        };
        const merged = { ...existing, ...studyPatch };
        if (merged.typedCompleted || merged.spokenChecked) {
          merged.completed = true;
        }
        return {
          ...cur,
          wordStudyById: {
            ...cur.wordStudyById,
            [entryId]: merged,
          },
        };
      });
    },
    [patchRun],
  );

  const handleCompleteWritingASentence = useCallback(
    (sentence: ReadingSentenceItem) => {
      patchRun((cur) => {
        const nextSubs = {
          ...cur.writingASubmissions,
          [sentence.id]: {
            itemId: sentence.id,
            activity: "text_based" as const,
            userText: sentence.text,
            scorePct: 100,
            passed: true,
            matchedTargetWords: [],
            missingTargetWords: [],
            strengthsEn: ["Typed accurately."],
            strengthsAr: ["تمت الكتابة بدقة."],
            issuesEn: [],
            issuesAr: [],
            correctedExampleEn: sentence.text,
            correctedExampleAr: sentence.arabic,
            updatedAt: new Date().toISOString(),
          },
        };
        return {
          ...cur,
          writingADrafts: { ...cur.writingADrafts, [sentence.id]: sentence.text },
          writingASubmissions: nextSubs,
          writingACompleted: Object.keys(nextSubs).length >= writingASentences.length,
        };
      });
    },
    [patchRun, writingASentences.length],
  );

  const handleAdvanceWritingA = useCallback(() => {
    audioManager.stop();
    if (safeSentenceIdx < writingASentences.length - 1) {
      patchRun({ writingASentenceIdx: safeSentenceIdx + 1 });
    } else {
      patchRun({ writingACompleted: true, currentStep: "writing_b" });
    }
  }, [patchRun, safeSentenceIdx, writingASentences.length]);

  const handleCheckWritingB = useCallback(
    (text: string) => {
      const sub = evaluateWritingSubmission(writingBItem, text, entries);
      patchRun((cur) => ({
        ...cur,
        writingBDrafts: { ...cur.writingBDrafts, [writingBItem.id]: text },
        writingBSubmissions: { ...cur.writingBSubmissions, [writingBItem.id]: sub },
        writingBCompleted: true,
      }));
    },
    [entries, patchRun, writingBItem],
  );

  const handleSaveSpeakingAttempt = useCallback(
    (attempt: SpeakingStageAttempt) => {
      patchRun((cur) => ({
        ...cur,
        speakingAttempts: [...cur.speakingAttempts, attempt],
        speakingCompleted: true,
      }));
    },
    [patchRun],
  );

  const handleSpeakingDecision = useCallback(
    (attemptId: string, decision: "kept" | "redo_requested") => {
      patchRun((cur) => ({
        ...cur,
        speakingAttempts: cur.speakingAttempts.map((a) =>
          a.attemptId === attemptId ? { ...a, attemptDecision: decision } : a,
        ),
        speakingCompleted: decision === "kept" ? true : cur.speakingCompleted,
      }));
    },
    [patchRun],
  );

  const finalizeReportAndAdvance = useCallback(
    (runOverride?: VocabStageRunState) => {
      const targetRun = runOverride ?? run;
      const report: VocabStageReport = buildVocabStageReport(targetRun, reading);
      onSaveSlice((prev) => {
        const cur = runOverride ?? prev.activeRun ?? targetRun;
        const completedSet = new Set(prev.completedEntryIds);
        const levelSet = new Set(prev.completedByLevel?.[cur.cefr] ?? []);
        for (const id of cur.entryIds) {
          completedSet.add(id);
          levelSet.add(id);
        }

        let nextCursor = prev.nextCursorOrder;
        if (cur.mode === "sequential") {
          const nextUncompleted = entries[entries.length - 1]
            ? Math.min(51, entries[entries.length - 1]!.order + 1)
            : prev.nextCursorOrder;
          nextCursor = Math.max(prev.nextCursorOrder, nextUncompleted);
        }

        const filteredReports = prev.reports.filter((r) => r.reportId !== report.reportId);

        return {
          ...prev,
          nextCursorOrder: nextCursor,
          completedEntryIds: [...completedSet],
          completedByLevel: {
            ...prev.completedByLevel,
            [cur.cefr]: [...levelSet],
          },
          reports: [report, ...filteredReports].slice(0, 30),
          activeRun: {
            ...cur,
            currentStep: "report",
            completedAt: report.completedAt,
            updatedAt: report.completedAt,
          },
        };
      });
    },
    [entries, onSaveSlice, reading, run],
  );

  const handleAdvanceSpeakingToPickWords = useCallback(() => {
    audioManager.stop();
    patchRun((cur) => {
      const mergedPracticed = Array.from(
        new Set([
          ...(cur.sessionPracticedWords ?? []),
          ...Array.from(getSessionPracticedWordSet(cur, entries)),
        ]),
      );
      return {
        ...cur,
        speakingCompleted: true,
        sessionPracticedWords: mergedPracticed,
        currentStep: "pick_words",
      };
    });
  }, [entries, patchRun]);

  const handleStartPickWordsRound = useCallback(
    async (selectedWords: string[]) => {
      const cleanSelected = Array.from(new Set(selectedWords.map((w) => w.trim()).filter(Boolean)));
      if (cleanSelected.length === 0) return;

      onSaveSlice((prev) => {
        const cur = prev.activeRun ?? run;
        const currentRound = Math.max(1, cur.roundNumber ?? 1);
        const nextRound = currentRound + 1;
        const existingByRound: Record<string, typeof baseReading> = {
          ...(cur.roundReadingsByNumber ?? {}),
        };
        if (!existingByRound["1"]) {
          existingByRound["1"] = baseReading;
        }
        const previousPassageTexts = [
          baseReading.paragraphs.map((p) => p.text).join(" "),
          ...Object.values(existingByRound).map((r) => r.paragraphs.map((p) => p.text).join(" ")),
        ];

        const nextReading = buildPickWordsCustomReading({
          selectedWords: cleanSelected,
          entries,
          cefr: cur.cefr,
          roundNumber: nextRound,
          previousPassageTexts,
        });

        const nextPracticed = Array.from(
          new Set([
            ...(cur.sessionPracticedWords ?? []),
            ...Array.from(getSessionPracticedWordSet(cur, entries)),
            ...cleanSelected.map((w) => w.toLowerCase()),
          ]),
        );

        const now = new Date().toISOString();
        return {
          ...prev,
          cachedReadings: {
            ...prev.cachedReadings,
            [nextReading.cacheKey]: nextReading,
          },
          activeRun: {
            ...cur,
            roundNumber: nextRound,
            roundReadingsByNumber: {
              ...existingByRound,
              [String(nextRound)]: nextReading,
            },
            readingCacheKey: nextReading.cacheKey,
            roundTargetWords: cleanSelected,
            pickWordsSelected: [],
            sessionPracticedWords: nextPracticed,
            pickWordsHistory: [
              ...(cur.pickWordsHistory ?? []),
              {
                round: nextRound,
                words: cleanSelected,
                readingCacheKey: nextReading.cacheKey,
                createdAt: now,
              },
            ],
            readingListened: false,
            readingCompleted: false,
            writingASentenceIdx: 0,
            writingADrafts: {},
            writingASubmissions: {},
            writingACompleted: false,
            writingBDrafts: {},
            writingBSubmissions: {},
            writingBCompleted: false,
            speakingAttempts: [],
            speakingCompleted: false,
            currentStep: "reading",
            updatedAt: now,
          },
        };
      });
    },
    [baseReading, entries, onSaveSlice, run],
  );

  const handleConfirmMasteredToAssessment = useCallback(() => {
    audioManager.stop();
    patchRun((cur) => ({
      ...cur,
      masteryConfirmedAt: new Date().toISOString(),
      currentStep: "assessment",
    }));
  }, [patchRun]);

  const handleFinishAssessment = useCallback(() => {
    audioManager.stop();
    const grade = gradeVocabAssessment(assessmentItems, run.assessmentAnswers ?? {});
    const updatedRun: VocabStageRunState = {
      ...run,
      assessmentSubmitted: true,
      assessmentScorePct: grade.scorePct,
      assessmentNeedsReviewEntryIds: grade.wrongEntryIds,
      updatedAt: new Date().toISOString(),
    };
    finalizeReportAndAdvance(updatedRun);
  }, [assessmentItems, finalizeReportAndAdvance, run]);

  const handleFinishDone = useCallback(() => {
    audioManager.stop();
    void exitFullscreenSafely();
    onSaveSlice((prev) => {
      const completedSet = new Set(prev.completedEntryIds);
      const levelSet = new Set(prev.completedByLevel?.[run.cefr] ?? []);
      for (const id of run.entryIds) {
        completedSet.add(id);
        levelSet.add(id);
      }
      return {
        ...prev,
        completedEntryIds: [...completedSet],
        completedByLevel: {
          ...prev.completedByLevel,
          [run.cefr]: [...levelSet],
        },
        activeRun: null,
      };
    });
    if (onFinishReport) {
      onFinishReport();
    } else {
      onExit();
    }
  }, [onExit, onFinishReport, onSaveSlice, run.cefr, run.entryIds]);

  const handleExitNow = useCallback(() => {
    audioManager.stop();
    void exitFullscreenSafely();
    onExit();
  }, [onExit]);

  const toggleFullscreen = useCallback(async () => {
    if (typeof document !== "undefined" && document.fullscreenElement) {
      await exitFullscreenSafely();
      setIsFullscreenActive(false);
    } else if (isFullscreenActive) {
      setIsFullscreenActive(false);
    } else {
      const mode = await enterFullscreenSafely(containerRef.current);
      if (mode === "native" || mode === "ios_overlay") {
        setIsFullscreenActive(true);
      }
    }
  }, [isFullscreenActive]);

  const handleRestartThisStep = useCallback(() => {
    audioManager.stop();
    setConfirmRestartOpen(false);
    setTypingInProgress(false);
    patchRun((cur) => {
      if (cur.currentStep === "words") {
        return { ...cur, currentWordIdx: 0, wordStudyById: {} };
      }
      if (cur.currentStep === "reading") {
        return { ...cur, readingListened: false };
      }
      if (cur.currentStep === "writing_a") {
        return {
          ...cur,
          writingASentenceIdx: 0,
          writingADrafts: {},
          writingASubmissions: {},
          writingACompleted: false,
        };
      }
      if (cur.currentStep === "writing_b") {
        return {
          ...cur,
          writingBDrafts: {},
          writingBSubmissions: {},
          writingBCompleted: false,
        };
      }
      if (cur.currentStep === "speaking") {
        return { ...cur, speakingAttempts: [], speakingCompleted: false };
      }
      if (cur.currentStep === "pick_words") {
        return { ...cur, pickWordsSelected: [], pickWordsHaloActive: false };
      }
      if (cur.currentStep === "assessment") {
        return {
          ...cur,
          assessmentAnswers: {},
          assessmentSubmitted: false,
          assessmentScorePct: null,
          assessmentNeedsReviewEntryIds: [],
        };
      }
      return { ...cur, currentStep: "words", currentWordIdx: 0 };
    });
    setStepResetNonce((n) => n + 1);
  }, [patchRun]);

  const handleRestartWholeSession = useCallback(() => {
    audioManager.stop();
    setConfirmRestartOpen(false);
    setTypingInProgress(false);
    timerController.reset(0);
    patchRun((cur) => ({
      ...cur,
      currentStep: "words",
      currentWordIdx: 0,
      wordStudyById: {},
      readingCacheKey: baseReading.cacheKey,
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
      readingListened: false,
      readingCompleted: false,
      writingASentenceIdx: 0,
      writingADrafts: {},
      writingASubmissions: {},
      writingACompleted: false,
      writingBDrafts: {},
      writingBSubmissions: {},
      writingBCompleted: false,
      speakingAttempts: [],
      speakingCompleted: false,
      completedAt: null,
    }));
    setStepResetNonce((n) => n + 1);
  }, [baseReading.cacheKey, patchRun, timerController]);

  const stepIndex = Math.max(0, STEP_ORDER.indexOf(run.currentStep));
  const progressFraction =
    run.currentStep === "words"
      ? 0.08 + ((run.currentWordIdx + 1) / Math.max(1, entries.length)) * 0.14
      : (stepIndex + 1) / STEP_ORDER.length;

  const stepMeta: Record<
    VocabStageStep,
    { badgeEn: string; badgeAr: string; titleEn: string; titleAr: string }
  > = {
    words: {
      badgeEn: "Step 1 of 8",
      badgeAr: "الخطوة 1 من 8",
      titleEn: "Words",
      titleAr: "الكلمات",
    },
    reading: {
      badgeEn: "Step 2 of 8",
      badgeAr: "الخطوة 2 من 8",
      titleEn: (run.roundNumber ?? 1) > 1 ? `Read · Round ${run.roundNumber}` : "Read",
      titleAr: (run.roundNumber ?? 1) > 1 ? `القراءة · الجولة ${run.roundNumber}` : "القراءة",
    },
    writing_a: {
      badgeEn: "Step 3 of 8",
      badgeAr: "الخطوة 3 من 8",
      titleEn: "Write",
      titleAr: "الكتابة",
    },
    writing_b: {
      badgeEn: "Step 4 of 8",
      badgeAr: "الخطوة 4 من 8",
      titleEn: "Write",
      titleAr: "الكتابة",
    },
    speaking: {
      badgeEn: "Step 5 of 8",
      badgeAr: "الخطوة 5 من 8",
      titleEn: "Read aloud",
      titleAr: "اقرأ بصوت عالٍ",
    },
    pick_words: {
      badgeEn: "Step 6 of 8",
      badgeAr: "الخطوة 6 من 8",
      titleEn: (run.roundNumber ?? 1) > 1 ? `Pick words · Round ${run.roundNumber}` : "Pick words",
      titleAr: (run.roundNumber ?? 1) > 1 ? `اختر كلمات · الجولة ${run.roundNumber}` : "اختر كلمات",
    },
    assessment: {
      badgeEn: "Step 7 of 8",
      badgeAr: "الخطوة 7 من 8",
      titleEn: "Final check",
      titleAr: "التقييم النهائي",
    },
    report: {
      badgeEn: "Step 8 of 8",
      badgeAr: "الخطوة 8 من 8",
      titleEn: "Report",
      titleAr: "التقرير",
    },
  };
  const activeMeta = stepMeta[run.currentStep];

  const handleAdvanceWord = useCallback(() => {
    audioManager.stop();
    if (run.currentWordIdx < entries.length - 1) {
      patchRun({ currentWordIdx: run.currentWordIdx + 1 });
    } else {
      patchRun({ currentStep: "reading" });
    }
  }, [entries.length, patchRun, run.currentWordIdx]);

  const handleBackFooter = useCallback(() => {
    audioManager.stop();
    if (run.currentStep === "words") {
      if (run.currentWordIdx > 0) {
        patchRun({ currentWordIdx: run.currentWordIdx - 1 });
      } else {
        handleExitNow();
      }
      return;
    }
    if (run.currentStep === "reading" && (run.roundNumber ?? 1) > 1) {
      patchRun((cur) => {
        const prevRound = Math.max(1, (cur.roundNumber ?? 2) - 1);
        const prevReading = cur.roundReadingsByNumber?.[String(prevRound)] ?? baseReading;
        const prevHist = (cur.pickWordsHistory ?? []).find((h) => h.round === prevRound);
        return {
          ...cur,
          roundNumber: prevRound,
          readingCacheKey: prevReading.cacheKey,
          roundTargetWords: prevRound <= 1 ? [] : (prevHist?.words ?? []),
          currentStep: "pick_words",
        };
      });
      return;
    }
    if (run.currentStep === "writing_a") {
      if (safeSentenceIdx > 0) {
        patchRun({ writingASentenceIdx: safeSentenceIdx - 1 });
      } else {
        patchRun({ currentStep: "reading" });
      }
      return;
    }
    const prevStep = STEP_ORDER[Math.max(0, stepIndex - 1)] ?? "words";
    patchRun({ currentStep: prevStep });
  }, [
    baseReading,
    handleExitNow,
    patchRun,
    run.currentStep,
    run.currentWordIdx,
    run.roundNumber,
    safeSentenceIdx,
    stepIndex,
  ]);

  const handlePrimaryFooter = useCallback(() => {
    audioManager.stop();
    if (run.currentStep === "words") {
      handleAdvanceWord();
      return;
    }
    if (run.currentStep === "reading") {
      patchRun({ readingCompleted: true, currentStep: "writing_a", writingASentenceIdx: 0 });
      return;
    }
    if (run.currentStep === "writing_a") {
      handleAdvanceWritingA();
      return;
    }
    if (run.currentStep === "writing_b") {
      const draft = (run.writingBDrafts[writingBItem.id] ?? "").trim();
      if (draft && !run.writingBSubmissions[writingBItem.id]) {
        const sub = evaluateWritingSubmission(writingBItem, draft, entries);
        patchRun((cur) => ({
          ...cur,
          writingBSubmissions: { ...cur.writingBSubmissions, [writingBItem.id]: sub },
          writingBCompleted: true,
          currentStep: "speaking",
        }));
      } else {
        patchRun({ writingBCompleted: true, currentStep: "speaking" });
      }
      return;
    }
    if (run.currentStep === "speaking") {
      handleAdvanceSpeakingToPickWords();
      return;
    }
    handleFinishDone();
  }, [
    entries,
    handleAdvanceSpeakingToPickWords,
    handleAdvanceWord,
    handleAdvanceWritingA,
    handleFinishDone,
    patchRun,
    run.currentStep,
    run.writingBDrafts,
    run.writingBSubmissions,
    writingBItem,
  ]);

  const primaryLabel =
    run.currentStep === "words"
      ? run.currentWordIdx < entries.length - 1
        ? lang === "ar"
          ? "التالي"
          : "Next"
        : lang === "ar"
          ? "إنهاء"
          : "Finish"
      : run.currentStep === "reading" ||
          run.currentStep === "writing_a" ||
          run.currentStep === "writing_b"
        ? lang === "ar"
          ? "التالي"
          : "Next"
        : run.currentStep === "speaking"
          ? run.speakingAttempts.length > 0
            ? lang === "ar"
              ? "التالي"
              : "Next"
            : lang === "ar"
              ? "تخطي"
              : "Skip"
          : lang === "ar"
            ? "تم"
            : "Done";

  const centerStat =
    run.currentStep === "words"
      ? `Word ${run.currentWordIdx + 1} of ${entries.length}`
      : run.currentStep === "reading"
        ? `Connected reading · ${entries.length} words`
        : run.currentStep === "writing_a"
          ? `Sentence ${safeSentenceIdx + 1} of ${writingASentences.length}`
          : run.currentStep === "writing_b"
            ? "Use the new words"
            : run.currentStep === "speaking"
              ? "Read the passage aloud"
              : "Session report";

  // Synchronously populate footerStore for steps without custom child registration
  useLayoutEffect(() => {
    if (run.currentStep === "pick_words" || run.currentStep === "assessment") {
      return;
    }
    const pageIndex =
      run.currentStep === "words"
        ? run.currentWordIdx
        : run.currentStep === "writing_a"
          ? safeSentenceIdx
          : undefined;
    const totalPages =
      run.currentStep === "words"
        ? entries.length
        : run.currentStep === "writing_a"
          ? writingASentences.length
          : undefined;
    const onJumpPage =
      run.currentStep === "words"
        ? (idx: number) => {
            audioManager.stop();
            patchRun({ currentWordIdx: idx });
          }
        : run.currentStep === "writing_a"
          ? (idx: number) => {
              audioManager.stop();
              patchRun({ writingASentenceIdx: idx });
            }
          : undefined;

    footerStore.setFooterState({
      backLabel: lang === "ar" ? "السابق" : "Back",
      onBack: handleBackFooter,
      primaryLabel,
      onPrimary: handlePrimaryFooter,
      centerStat,
      hideCenterStat: run.currentStep === "speaking",
      typingInProgress,
      modalOpen: confirmRestartOpen || confirmBackOpen || timerStatus.paused,
      hideArrowHint: true,
      ...(pageIndex !== undefined ? { pageIndex } : {}),
      ...(totalPages !== undefined ? { totalPages } : {}),
      ...(onJumpPage ? { onJumpPage } : {}),
    });
  }, [
    centerStat,
    confirmBackOpen,
    confirmRestartOpen,
    entries.length,
    footerStore,
    handleBackFooter,
    handlePrimaryFooter,
    lang,
    patchRun,
    primaryLabel,
    run.currentStep,
    run.currentWordIdx,
    safeSentenceIdx,
    timerStatus.paused,
    typingInProgress,
    writingASentences.length,
  ]);

  // Capture-phase ArrowLeft / ArrowRight step/word navigation matching StageSessionPage
  useEffect(() => {
    if (typeof window === "undefined") return;
    const onKeyDown = (event: KeyboardEvent) => {
      const footerSnap = footerStore.getSnapshot();
      const modalOpen =
        confirmBackOpen ||
        confirmRestartOpen ||
        timerStatus.paused ||
        Boolean(footerSnap.modalOpen);
      const el = event.target instanceof HTMLElement ? event.target : null;
      const dir = evaluatePageArrowKey({
        key: event.key,
        ctrlKey: event.ctrlKey,
        altKey: event.altKey,
        metaKey: event.metaKey,
        targetTagName: el?.tagName ?? null,
        isTypistProxyInput: Boolean(el?.hasAttribute?.("data-dh-typist-proxy")),
        isDndGrabbed: Boolean(el?.closest?.('[data-dh-dnd-grabbed="true"]')),
        isContentEditable: Boolean(el?.isContentEditable),
        isInsideTextRole: Boolean(el?.closest?.('[role="textbox"]')),
        isInsideSliderRole: Boolean(el?.closest?.('[role="slider"]')),
        typingInProgress: Boolean(footerSnap.typingInProgress),
        modalOpen,
      });
      if (!dir) return;

      const now = Date.now();
      if (now - lastArrowAtRef.current < 450) {
        event.preventDefault();
        return;
      }

      if (dir === "next" && footerSnap.onPrimary && !footerSnap.primaryDisabled) {
        event.preventDefault();
        lastArrowAtRef.current = now;
        footerSnap.onPrimary();
      } else if (dir === "prev" && footerSnap.onBack && !footerSnap.backDisabled) {
        event.preventDefault();
        lastArrowAtRef.current = now;
        footerSnap.onBack();
      }
    };
    window.addEventListener("keydown", onKeyDown, { capture: true });
    return () => window.removeEventListener("keydown", onKeyDown, { capture: true });
  }, [confirmBackOpen, confirmRestartOpen, footerStore, timerStatus.paused]);

  const existingReport =
    vocabStage.reports.find((r) => r.runId === run.runId) ?? buildVocabStageReport(run, reading);
  const latestSpeakingAttempt =
    run.speakingAttempts.find((a) => a.attemptDecision === "kept") ??
    run.speakingAttempts[run.speakingAttempts.length - 1] ??
    null;

  const showSpeedControl =
    run.currentStep === "words" ||
    run.currentStep === "reading" ||
    run.currentStep === "writing_a" ||
    run.currentStep === "speaking" ||
    run.currentStep === "assessment";
  const showTextSizeControl =
    run.currentStep === "reading" ||
    run.currentStep === "speaking" ||
    run.currentStep === "pick_words";
  const showArToggle =
    run.currentStep === "words" ||
    run.currentStep === "reading" ||
    run.currentStep === "writing_a" ||
    run.currentStep === "writing_b" ||
    run.currentStep === "assessment";
  const arPressed = run.currentStep === "words" ? wordsArabicEnabled : showArabicHelp;

  const headerControls =
    showSpeedControl || showTextSizeControl || showArToggle ? (
      <div className="flex items-center gap-1.5">
        {showSpeedControl && (
          <SpeedPopoverControl
            speed={sessionAudioSpeed}
            presets={STEP2_SPEED_PRESETS}
            uiLang={lang}
            alignment="center"
            buttonTestId="vocab-speed-button"
            popoverTestId="vocab-speed-popover"
            sliderTestId="vocab-speed-slider"
            onRateChange={(nextRate) => {
              setSessionAudioSpeed(normalizePlaybackRate(nextRate));
            }}
          />
        )}

        {showTextSizeControl && (
          <PickWordsTextSizeControl
            level={run.readingTextSizeLevel}
            onChangeLevel={(nextLevel) => patchRun({ readingTextSizeLevel: nextLevel })}
          />
        )}

        {showArToggle && (
          <button
            type="button"
            onClick={() => {
              if (run.currentStep === "words") {
                setWordsArabicEnabled((v) => !v);
              } else {
                setShowArabicHelp((v) => !v);
              }
            }}
            aria-pressed={arPressed}
            aria-label={
              run.currentStep === "reading" ? "Toggle Arabic translation" : "Toggle Arabic help"
            }
            className={`dh-simple-btn min-h-[40px] rounded-[12px] px-3 text-xs font-extrabold ${
              arPressed
                ? "border-[#2fd37a] bg-[#2fd37a]/15 text-[#2fd37a]"
                : "dh-simple-btn-surface text-[#a8a2a3]"
            }`}
          >
            AR
          </button>
        )}
      </div>
    ) : undefined;

  return (
    <SessionWorkspaceProvider value={workspaceContextValue}>
      <StageRoot ref={containerRef} motion={motion} stepKey={run.currentStep}>
        <StageHeader
          progressFraction={progressFraction}
          stepBadge={lang === "ar" ? activeMeta.badgeAr : activeMeta.badgeEn}
          stepTitle={lang === "ar" ? activeMeta.titleAr : activeMeta.titleEn}
          uiLang={lang}
          leadingRightControl={headerControls}
          paused={timerStatus.paused}
          pauseReason={timerStatus.pauseReason}
          onTogglePause={timerController.toggleManualPause}
          onResume={timerController.resume}
          onRestart={() => setConfirmRestartOpen(true)}
          isFullscreen={isFullscreenActive}
          onToggleFullscreen={() => void toggleFullscreen()}
          onExit={handleExitNow}
          exitLabel={lang === "ar" ? "خروج" : "Exit"}
        />

        {stepBannerVisible && (
          <div className="pointer-events-none fixed inset-x-0 top-16 z-50 flex justify-center">
            <div
              dir={lang === "ar" ? "rtl" : "ltr"}
              className="dh-fade-up rounded-full border border-[#2fd37a] bg-[#1b1819] px-5 py-2 text-xs font-extrabold text-[#2fd37a] shadow-lg"
            >
              {lang === "ar"
                ? `${activeMeta.badgeAr} · ${activeMeta.titleAr}`
                : `${activeMeta.badgeEn} · ${activeMeta.titleEn}`}
            </div>
          </div>
        )}

        <StageBody>
          {run.currentStep === "words" && (
            <VocabStepWords
              key={`words-${stepResetNonce}`}
              entries={entries}
              currentWordIdx={run.currentWordIdx}
              studyById={run.wordStudyById}
              lang={lang}
              audioSpeed={sessionAudioSpeed}
              showArabic={wordsArabicEnabled}
              sessionPaused={timerStatus.paused}
              onTypingStateChange={setTypingInProgress}
              onUpdateStudy={handleUpdateWordStudy}
              onAdvanceWord={handleAdvanceWord}
            />
          )}

          {run.currentStep === "reading" && (
            <VocabStepReading
              key={`reading-${run.roundNumber ?? 1}-${stepResetNonce}`}
              reading={reading}
              entries={entries}
              lang={lang}
              audioSpeed={sessionAudioSpeed}
              textSizeLevel={run.readingTextSizeLevel}
              showArabicHelp={showArabicHelp}
              listened={run.readingListened}
              sessionPaused={timerStatus.paused}
              onChangeTextSizeLevel={(nextLevel) => patchRun({ readingTextSizeLevel: nextLevel })}
              onMarkListened={() => patchRun({ readingListened: true })}
            />
          )}

          {run.currentStep === "writing_a" && (
            <VocabStepWritingA
              key={`writing-a-${run.roundNumber ?? 1}-${stepResetNonce}`}
              cefr={run.cefr}
              reading={reading}
              entries={entries}
              sentences={writingASentences}
              sentenceIdx={safeSentenceIdx}
              completedSentenceIds={completedSentenceIds}
              lang={lang}
              showArabicHelp={showArabicHelp}
              audioSpeed={sessionAudioSpeed}
              sessionPaused={timerStatus.paused}
              motion={motion}
              onTypingStateChange={setTypingInProgress}
              onJumpSentence={(idx) => patchRun({ writingASentenceIdx: idx })}
              onCompleteSentence={handleCompleteWritingASentence}
              onAdvanceSentence={handleAdvanceWritingA}
            />
          )}

          {run.currentStep === "writing_b" && (
            <VocabStepWriting
              key={`writing-b-${run.roundNumber ?? 1}-${stepResetNonce}`}
              cefr={run.cefr}
              item={writingBItem}
              entries={entries}
              draftText={run.writingBDrafts[writingBItem.id] ?? ""}
              submission={run.writingBSubmissions[writingBItem.id] ?? null}
              lang={lang}
              showArabicHelp={showArabicHelp}
              audioSpeed={sessionAudioSpeed}
              sessionPaused={timerStatus.paused}
              onTypingStateChange={setTypingInProgress}
              onChangeDraft={(text) =>
                patchRun((cur) => ({
                  ...cur,
                  writingBDrafts: { ...cur.writingBDrafts, [writingBItem.id]: text },
                }))
              }
              onCheckWriting={handleCheckWritingB}
            />
          )}

          {run.currentStep === "speaking" && (
            <VocabStepSpeaking
              key={`speaking-${run.roundNumber ?? 1}-${stepResetNonce}`}
              reading={reading}
              entries={entries}
              attempts={run.speakingAttempts}
              lang={lang}
              audioSpeed={sessionAudioSpeed}
              sessionPaused={timerStatus.paused}
              textSizeLevel={run.readingTextSizeLevel}
              onChangeTextSizeLevel={(nextLevel) => patchRun({ readingTextSizeLevel: nextLevel })}
              onSaveAttempt={handleSaveSpeakingAttempt}
              onDecision={handleSpeakingDecision}
              onAdvanceToReport={handleAdvanceSpeakingToPickWords}
            />
          )}

          {run.currentStep === "pick_words" && (
            <VocabStepPickWords
              key={`pick-words-${run.roundNumber ?? 1}-${reading.cacheKey}-${stepResetNonce}`}
              reading={reading}
              selectedWords={run.pickWordsSelected ?? []}
              practicedWordsSet={practicedWordsSet}
              haloActive={Boolean(run.pickWordsHaloActive)}
              lang={lang}
              audioSpeed={sessionAudioSpeed}
              textSizeLevel={run.readingTextSizeLevel}
              layoutMode={pickWordsLayout}
              sessionPaused={timerStatus.paused}
              sessionModalOpen={confirmRestartOpen || confirmBackOpen || timerStatus.paused}
              onToggleHalo={() =>
                patchRun((cur) => ({
                  ...cur,
                  pickWordsHaloActive: !cur.pickWordsHaloActive,
                }))
              }
              onChangeSelectedWords={(nextWords) => patchRun({ pickWordsSelected: nextWords })}
              onChangeTextSizeLevel={(nextLevel) => patchRun({ readingTextSizeLevel: nextLevel })}
              onBackStep={() => patchRun({ currentStep: "speaking" })}
              onStartRoundWithWords={handleStartPickWordsRound}
              onConfirmMastered={handleConfirmMasteredToAssessment}
            />
          )}

          {run.currentStep === "assessment" && (
            <VocabStepAssessment
              key={`assessment-${stepResetNonce}`}
              items={assessmentItems}
              answers={run.assessmentAnswers ?? {}}
              lang={lang}
              audioSpeed={sessionAudioSpeed}
              showArabicHelp={showArabicHelp}
              sessionPaused={timerStatus.paused}
              sessionModalOpen={confirmRestartOpen || confirmBackOpen || timerStatus.paused}
              onSelectAnswer={(itemId, optionIndex) =>
                patchRun((cur) => ({
                  ...cur,
                  assessmentAnswers: {
                    ...(cur.assessmentAnswers ?? {}),
                    [itemId]: optionIndex,
                  },
                }))
              }
              onBackStep={() => patchRun({ currentStep: "pick_words" })}
              onFinishAssessment={handleFinishAssessment}
            />
          )}

          {run.currentStep === "report" && (
            <VocabStepReport
              report={existingReport}
              lang={lang}
              audioSpeed={sessionAudioSpeed}
              readingWpm={
                latestSpeakingAttempt && !latestSpeakingAttempt.micUnavailable
                  ? latestSpeakingAttempt.wpm
                  : null
              }
              onPracticeReviewWord={(entryId) => {
                const idx = entries.findIndex((e) => e.id === entryId);
                if (idx >= 0) {
                  patchRun({ currentStep: "words", currentWordIdx: idx });
                }
              }}
            />
          )}
        </StageBody>

        <StageFooter footerStore={footerStore} timerController={timerController} uiLang={lang} />

        {timerStatus.paused && (
          <div
            role="dialog"
            aria-modal="true"
            aria-label={pickUi(UI_STRINGS.session.pausedNotice, lang)}
            className="fixed inset-0 z-50 flex items-center justify-center bg-[#0f0d0e]/92 p-4"
          >
            <div
              dir={lang === "ar" ? "rtl" : "ltr"}
              className="dh-fade-up dh-simple-card w-full max-w-sm space-y-5 p-6 text-center"
            >
              <div className="space-y-1.5">
                <p className="text-xs font-extrabold uppercase tracking-wider text-[#2fd37a]">
                  {lang === "ar" ? activeMeta.badgeAr : activeMeta.badgeEn}
                </p>
                <h2 className="text-xl font-extrabold text-[#f4f1f0]">
                  {pickUi(UI_STRINGS.session.pausedNotice, lang)}
                </h2>
                <p className="text-xs text-[#a8a2a3]">
                  {lang === "ar"
                    ? "تم إيقاف المؤقت والصوت مؤقتاً حتى تعود."
                    : "Your session timer and audio are paused until you resume."}
                </p>
              </div>
              <div className="flex flex-col gap-2.5 sm:flex-row">
                <button
                  type="button"
                  onClick={timerController.resume}
                  className="dh-simple-btn dh-simple-btn-primary flex-1"
                >
                  {pickUi(UI_STRINGS.session.resume, lang)}
                </button>
                <button
                  type="button"
                  onClick={handleExitNow}
                  className="dh-simple-btn dh-simple-btn-surface flex-1"
                >
                  {pickUi(UI_STRINGS.session.exit, lang)}
                </button>
              </div>
            </div>
          </div>
        )}

        <SimpleConfirmDialog
          open={confirmRestartOpen}
          dir={lang === "ar" ? "rtl" : "ltr"}
          title={pickUi(UI_STRINGS.session.restartConfirmTitle, lang)}
          description={pickUi(UI_STRINGS.session.restartStepConfirmBody, lang)}
          onClose={() => setConfirmRestartOpen(false)}
          actions={[
            {
              label: pickUi(UI_STRINGS.settings.cancel, lang),
              variant: "surface",
              onClick: () => setConfirmRestartOpen(false),
            },
            {
              label: pickUi(UI_STRINGS.session.restartStep, lang),
              variant: "primary",
              onClick: handleRestartThisStep,
            },
            {
              label: lang === "ar" ? "إعادة الجلسة" : "Restart session",
              variant: "danger",
              onClick: handleRestartWholeSession,
            },
          ]}
        />

        <SimpleConfirmDialog
          open={confirmBackOpen}
          dir={lang === "ar" ? "rtl" : "ltr"}
          title={pickUi(UI_STRINGS.session.exitConfirm, lang)}
          onClose={() => setConfirmBackOpen(false)}
          actions={[
            {
              label: lang === "ar" ? "البقاء في الجلسة" : "Stay in session",
              variant: "surface",
              onClick: () => setConfirmBackOpen(false),
            },
            {
              label: lang === "ar" ? "خروج وحفظ" : "Exit & save",
              variant: "primary",
              onClick: () => {
                setConfirmBackOpen(false);
                handleExitNow();
              },
            },
          ]}
        />
      </StageRoot>
    </SessionWorkspaceProvider>
  );
}
