import {
  memo,
  useCallback,
  useEffect,
  useLayoutEffect,
  useMemo,
  useRef,
  useState,
  useSyncExternalStore,
  type CSSProperties,
} from "react";
import type { PickWordsLayout } from "@/lib/simple/schemas";
import type { ConnectedReadingArtifact } from "@/lib/simple/vocab-stage/schemas";
import type { UiLang } from "@/content/simple/ui-strings";
import { readingArtifactToStoryPart } from "@/lib/simple/vocab-stage/engine";
import { audioManager } from "@/lib/simple/audio/audio-manager";
import { flushActivityQueueSync, logActivity } from "@/lib/simple/activity/logger";
import { useEffectiveReducedMotion } from "@/lib/simple/motion";
import {
  TEXT_SIZE_DEFAULT_LEVEL,
  buildStoryParagraphs,
  clampTextSizeLevel,
  type PickPageSlice,
  type PickParagraph,
} from "@/lib/simple/pick-words-layout";
import { useRegisterSessionFooter } from "@/components/simple/SessionWorkspaceContext";
import {
  PickWordsLiveRegion,
  PickWordsTray,
  type PickWordsLiveRegionHandle,
  type PickWordsTrayHandle,
} from "@/components/simple/stage/PickWordsTray";
import {
  StoryTextSurface,
  type StoryTextSurfaceHandle,
} from "@/components/simple/stage/StoryTextSurface";

const useIsomorphicLayoutEffect = typeof window !== "undefined" ? useLayoutEffect : useEffect;

interface WordVisualSnapshot {
  readonly selected: boolean;
  readonly fading: boolean;
  readonly practicedHalo: boolean;
}

const SNAP_DEFAULT: WordVisualSnapshot = Object.freeze({
  selected: false,
  fading: false,
  practicedHalo: false,
});
const SNAP_HALO: WordVisualSnapshot = Object.freeze({
  selected: false,
  fading: false,
  practicedHalo: true,
});
const SNAP_SELECTED: WordVisualSnapshot = Object.freeze({
  selected: true,
  fading: false,
  practicedHalo: false,
});
const SNAP_SELECTED_HALO: WordVisualSnapshot = Object.freeze({
  selected: true,
  fading: false,
  practicedHalo: true,
});
const SNAP_FADING: WordVisualSnapshot = Object.freeze({
  selected: true,
  fading: true,
  practicedHalo: false,
});
const SNAP_FADING_HALO: WordVisualSnapshot = Object.freeze({
  selected: true,
  fading: true,
  practicedHalo: true,
});

interface VocabPickWordButtonProps {
  clean: string;
  word: string;
  wordOrdinal: number | null;
  onToggleWord: (cleanWord: string, sourceEl: HTMLElement) => void;
  subscribeWord: (cleanWord: string, listener: () => void) => () => void;
  getWordSnapshot: (cleanWord: string) => WordVisualSnapshot;
}

const VocabPickWordButton = memo(function VocabPickWordButton({
  clean,
  word,
  wordOrdinal,
  onToggleWord,
  subscribeWord,
  getWordSnapshot,
}: VocabPickWordButtonProps) {
  const subscribe = useCallback(
    (listener: () => void) => subscribeWord(clean, listener),
    [subscribeWord, clean],
  );
  const getSnap = useCallback(() => getWordSnapshot(clean), [getWordSnapshot, clean]);
  const snap = useSyncExternalStore(subscribe, getSnap, getSnap);

  return (
    <button
      type="button"
      onClick={(e) => onToggleWord(clean, e.currentTarget)}
      aria-pressed={snap.selected}
      data-w={wordOrdinal ?? undefined}
      data-word-clean={clean}
      data-selected={snap.selected ? "true" : "false"}
      data-highlight-fading={snap.fading ? "true" : undefined}
      data-practiced-halo={snap.practicedHalo ? "true" : "false"}
      className="dh-pick-word focus-visible:outline-2 focus-visible:outline-[#2fd37a]"
    >
      {word}
    </button>
  );
});

interface VocabPickParagraphProps {
  para: PickParagraph;
  paraIdx: number;
  startTokenIdx: number;
  endTokenIdx: number;
  className: string;
  fontStyle: CSSProperties;
  onToggleWord: (cleanWord: string, sourceEl: HTMLElement) => void;
  subscribeWord: (cleanWord: string, listener: () => void) => () => void;
  getWordSnapshot: (cleanWord: string) => WordVisualSnapshot;
}

const VocabPickParagraph = memo(function VocabPickParagraph({
  para,
  paraIdx,
  startTokenIdx,
  endTokenIdx,
  className,
  fontStyle,
  onToggleWord,
  subscribeWord,
  getWordSnapshot,
}: VocabPickParagraphProps) {
  return (
    <p data-pick-para={paraIdx} className={className} style={fontStyle}>
      {para.tokens.slice(startTokenIdx, endTokenIdx).map((tok, offset) => {
        const tIdx = startTokenIdx + offset;
        if (!tok.isWord) {
          return <span key={tIdx}>{tok.raw}</span>;
        }
        return (
          <span key={tIdx}>
            {tok.leading}
            <VocabPickWordButton
              clean={tok.clean}
              word={tok.word}
              wordOrdinal={tok.wordOrdinal}
              onToggleWord={onToggleWord}
              subscribeWord={subscribeWord}
              getWordSnapshot={getWordSnapshot}
            />
            {tok.trailing}
          </span>
        );
      })}
    </p>
  );
});

interface VocabStepPickWordsProps {
  reading: ConnectedReadingArtifact;
  selectedWords: string[];
  practicedWordsSet: ReadonlySet<string>;
  haloActive: boolean;
  lang: UiLang;
  audioSpeed: number;
  textSizeLevel?: number;
  layoutMode?: PickWordsLayout;
  sessionPaused?: boolean;
  sessionModalOpen?: boolean;
  generationDelayMs?: number;
  onToggleHalo: () => void;
  onChangeSelectedWords: (nextWords: string[]) => void;
  onChangeTextSizeLevel: (nextLevel: number) => void;
  onBackStep: () => void;
  onStartRoundWithWords: (words: string[]) => Promise<void> | void;
  onConfirmMastered: () => void;
}

export function VocabStepPickWords({
  reading,
  selectedWords,
  practicedWordsSet,
  haloActive,
  lang,
  audioSpeed,
  textSizeLevel = TEXT_SIZE_DEFAULT_LEVEL,
  layoutMode = "pages",
  sessionPaused = false,
  sessionModalOpen = false,
  generationDelayMs = 450,
  onToggleHalo,
  onChangeSelectedWords,
  onChangeTextSizeLevel,
  onBackStep,
  onStartRoundWithWords,
  onConfirmMastered,
}: VocabStepPickWordsProps) {
  const isAr = lang === "ar";
  const effectiveSizeLevel = clampTextSizeLevel(textSizeLevel);
  const wrapperRef = useRef<HTMLDivElement | null>(null);
  const surfaceRef = useRef<StoryTextSurfaceHandle | null>(null);
  const trayHandleRef = useRef<PickWordsTrayHandle | null>(null);
  const liveRegionRef = useRef<PickWordsLiveRegionHandle | null>(null);
  const mountedRef = useRef(true);
  const genTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const reducedMotion = useEffectiveReducedMotion(undefined, wrapperRef);

  const [columnWidthPx, setColumnWidthPx] = useState(1200);
  const [isGenerating, setIsGenerating] = useState(false);
  const [generatingWords, setGeneratingWords] = useState<string[]>([]);
  const [generationError, setGenerationError] = useState<string | null>(null);
  const [confirmMasteredOpen, setConfirmMasteredOpen] = useState(false);

  useEffect(() => {
    mountedRef.current = true;
    return () => {
      mountedRef.current = false;
      if (genTimerRef.current !== null) {
        clearTimeout(genTimerRef.current);
        genTimerRef.current = null;
      }
      audioManager.stop();
      flushActivityQueueSync();
    };
  }, []);

  const storyPart = useMemo(() => readingArtifactToStoryPart(reading), [reading]);
  const paragraphs = useMemo(() => buildStoryParagraphs(storyPart), [storyPart]);

  // Preserve Set identity when chips are only reordered
  const selectedMembershipKey = useMemo(() => {
    if (selectedWords.length === 0) return "";
    return Array.from(new Set(selectedWords.map((w) => w.toLowerCase())))
      .sort()
      .join("\u0000");
  }, [selectedWords]);

  const selectedSet = useMemo(
    () => new Set(selectedMembershipKey ? selectedMembershipKey.split("\u0000") : []),
    [selectedMembershipKey],
  );

  // Ref-backed external word subscription store matching StageStep3PickWords
  const deferredUnhighlightMapRef = useRef<Map<string, number>>(new Map());
  const highlightFadingMapRef = useRef<Map<string, number>>(new Map());
  const deferredTimersRef = useRef<Map<string, ReturnType<typeof setTimeout>>>(new Map());
  const latestSelectedSetRef = useRef<ReadonlySet<string>>(selectedSet);
  latestSelectedSetRef.current = selectedSet;
  const latestHaloActiveRef = useRef(haloActive);
  latestHaloActiveRef.current = haloActive;
  const latestPracticedSetRef = useRef<ReadonlySet<string>>(practicedWordsSet);
  latestPracticedSetRef.current = practicedWordsSet;
  const listenersByWordRef = useRef<Map<string, Set<() => void>>>(new Map());
  const notifiedSnapshotRef = useRef<Map<string, WordVisualSnapshot>>(new Map());

  const getWordSnapshot = useCallback((wordClean: string): WordVisualSnapshot => {
    const clean = wordClean.toLowerCase();
    const isPicked =
      latestSelectedSetRef.current.has(clean) || deferredUnhighlightMapRef.current.has(clean);
    const showHalo = latestHaloActiveRef.current && latestPracticedSetRef.current.has(clean);

    if (isPicked) {
      if (highlightFadingMapRef.current.has(clean)) {
        return showHalo ? SNAP_FADING_HALO : SNAP_FADING;
      }
      return showHalo ? SNAP_SELECTED_HALO : SNAP_SELECTED;
    }
    return showHalo ? SNAP_HALO : SNAP_DEFAULT;
  }, []);

  const subscribeWord = useCallback(
    (wordClean: string, listener: () => void) => {
      const clean = wordClean.toLowerCase();
      let set = listenersByWordRef.current.get(clean);
      if (!set) {
        set = new Set();
        listenersByWordRef.current.set(clean, set);
      }
      set.add(listener);
      if (!notifiedSnapshotRef.current.has(clean)) {
        notifiedSnapshotRef.current.set(clean, getWordSnapshot(clean));
      }
      return () => {
        const currentSet = listenersByWordRef.current.get(clean);
        if (currentSet) {
          currentSet.delete(listener);
          if (currentSet.size === 0) {
            listenersByWordRef.current.delete(clean);
            notifiedSnapshotRef.current.delete(clean);
          }
        }
      };
    },
    [getWordSnapshot],
  );

  const notifyWordIfChanged = useCallback(
    (wordClean: string) => {
      const clean = wordClean.toLowerCase();
      const nextSnap = getWordSnapshot(clean);
      const prevSnap = notifiedSnapshotRef.current.get(clean);
      if (prevSnap !== nextSnap) {
        notifiedSnapshotRef.current.set(clean, nextSnap);
        const listeners = listenersByWordRef.current.get(clean);
        if (listeners) {
          for (const listener of Array.from(listeners)) {
            listener();
          }
        }
      }
    },
    [getWordSnapshot],
  );

  useIsomorphicLayoutEffect(() => {
    for (const clean of Array.from(listenersByWordRef.current.keys())) {
      notifyWordIfChanged(clean);
    }
  }, [selectedSet, haloActive, practicedWordsSet, notifyWordIfChanged]);

  const endDeferredUnhighlight = useCallback(
    (wordClean: string, tapId?: number, options?: { deferNotify?: boolean }) => {
      const clean = wordClean.toLowerCase();
      const activeTapId = deferredUnhighlightMapRef.current.get(clean);
      if (tapId !== undefined && activeTapId !== undefined && activeTapId !== tapId) {
        return;
      }
      const prevTimer = deferredTimersRef.current.get(clean);
      if (prevTimer !== undefined) {
        clearTimeout(prevTimer);
        deferredTimersRef.current.delete(clean);
      }
      const removedDeferred = deferredUnhighlightMapRef.current.delete(clean);
      const removedFading = highlightFadingMapRef.current.delete(clean);
      if ((removedDeferred || removedFading) && !options?.deferNotify) {
        notifyWordIfChanged(clean);
      }
    },
    [notifyWordIfChanged],
  );

  const startDeferredUnhighlight = useCallback(
    (wordClean: string, tapId: number) => {
      const clean = wordClean.toLowerCase();
      const prevTimer = deferredTimersRef.current.get(clean);
      if (prevTimer !== undefined) {
        clearTimeout(prevTimer);
        deferredTimersRef.current.delete(clean);
      }
      highlightFadingMapRef.current.delete(clean);
      deferredUnhighlightMapRef.current.set(clean, tapId);
      notifyWordIfChanged(clean);
      const failsafe = setTimeout(() => {
        deferredTimersRef.current.delete(clean);
        if (deferredUnhighlightMapRef.current.get(clean) === tapId) {
          deferredUnhighlightMapRef.current.delete(clean);
          highlightFadingMapRef.current.delete(clean);
          notifyWordIfChanged(clean);
        }
      }, 350);
      deferredTimersRef.current.set(clean, failsafe);
    },
    [notifyWordIfChanged],
  );

  const startHighlightFade = useCallback(
    (wordClean: string, tapId: number) => {
      const clean = wordClean.toLowerCase();
      if (deferredUnhighlightMapRef.current.get(clean) !== tapId) {
        return;
      }
      highlightFadingMapRef.current.set(clean, tapId);
      notifyWordIfChanged(clean);
    },
    [notifyWordIfChanged],
  );

  const clearAllDeferredUnhighlights = useCallback(() => {
    for (const timer of deferredTimersRef.current.values()) {
      clearTimeout(timer);
    }
    deferredTimersRef.current.clear();
    if (deferredUnhighlightMapRef.current.size > 0 || highlightFadingMapRef.current.size > 0) {
      deferredUnhighlightMapRef.current.clear();
      highlightFadingMapRef.current.clear();
      for (const clean of Array.from(listenersByWordRef.current.keys())) {
        notifyWordIfChanged(clean);
      }
    }
  }, [notifyWordIfChanged]);

  useEffect(() => {
    const deferredTimers = deferredTimersRef.current;
    return () => {
      for (const timer of deferredTimers.values()) {
        clearTimeout(timer);
      }
      deferredTimers.clear();
    };
  }, []);

  const selectedWordsRef = useRef(selectedWords);
  selectedWordsRef.current = selectedWords;
  const selectedSetRef = useRef(selectedSet);
  selectedSetRef.current = selectedSet;
  const onChangeSelectedWordsRef = useRef(onChangeSelectedWords);
  onChangeSelectedWordsRef.current = onChangeSelectedWords;
  const storyIdRef = useRef(reading.cacheKey);
  storyIdRef.current = reading.cacheKey;
  const audioSpeedRef = useRef(audioSpeed);
  audioSpeedRef.current = audioSpeed;
  const nextTapIdRef = useRef(0);

  const handleToggleWord = useCallback(
    (wordClean: string, sourceEl: HTMLElement) => {
      if (sessionPaused || isGenerating) return;
      const clean = wordClean.toLowerCase();
      if (!clean) return;

      if (selectedSetRef.current.has(clean)) {
        const tapId = ++nextTapIdRef.current;
        const targetRect = surfaceRef.current?.getVisibleElementRect(sourceEl) ?? null;
        const startedReverse =
          trayHandleRef.current?.prepareWordRemove({
            tapId,
            word: clean,
            targetRect,
            onStartFadeOut: () => startHighlightFade(clean, tapId),
            onLand: () => endDeferredUnhighlight(clean, tapId),
          }) ?? false;
        if (startedReverse) {
          startDeferredUnhighlight(clean, tapId);
        } else {
          endDeferredUnhighlight(clean, undefined, { deferNotify: true });
        }
        liveRegionRef.current?.announce(`${clean} removed`);
        onChangeSelectedWordsRef.current(
          selectedWordsRef.current.filter((w) => w.toLowerCase() !== clean),
        );
      } else {
        endDeferredUnhighlight(clean, undefined, { deferNotify: true });
        const tapId = ++nextTapIdRef.current;
        const startRect = sourceEl.getBoundingClientRect();
        trayHandleRef.current?.prepareWordAdd({ tapId, word: clean, startRect });
        audioManager.speakText(clean, audioSpeedRef.current);
        logActivity({
          type: "word_picked",
          area: "vocabulary",
          stageId: storyIdRef.current,
          step: 6,
          word: clean,
        });
        liveRegionRef.current?.announce(`${clean} selected`);
        onChangeSelectedWordsRef.current([...selectedWordsRef.current, clean]);
      }
    },
    [
      endDeferredUnhighlight,
      isGenerating,
      sessionPaused,
      startDeferredUnhighlight,
      startHighlightFade,
    ],
  );

  const handleRemoveFromTray = useCallback((wordClean: string) => {
    const clean = wordClean.toLowerCase();
    if (!selectedSetRef.current.has(clean)) return;
    onChangeSelectedWordsRef.current(
      selectedWordsRef.current.filter((w) => w.toLowerCase() !== clean),
    );
  }, []);

  const handleReorderWords = useCallback((nextWords: string[]) => {
    onChangeSelectedWordsRef.current(nextWords);
  }, []);

  const handleAnnounce = useCallback((message: string) => {
    liveRegionRef.current?.announce(message);
  }, []);

  const handleAnimBusyChange = useCallback((busy: boolean) => {
    surfaceRef.current?.setLayoutPausedSync(busy);
  }, []);

  const handleFindVisibleWordRect = useCallback(
    (wordClean: string) => surfaceRef.current?.findFirstVisibleWordRect(wordClean) ?? null,
    [],
  );

  const handlePageChange = useCallback(() => {
    clearAllDeferredUnhighlights();
    trayHandleRef.current?.clearAllFlights();
  }, [clearAllDeferredUnhighlights]);

  const handleStepArrowNav = useCallback(
    (dir: "prev" | "next") => surfaceRef.current?.handleStepArrowNav(dir) ?? false,
    [],
  );

  const handlePrimaryPress = useCallback(() => {
    audioManager.stop();
    if (isGenerating || sessionPaused) return;

    const current = selectedWordsRef.current;
    if (current.length === 0) {
      setConfirmMasteredOpen(true);
      return;
    }

    const wordsToBuild = [...current];
    setGenerationError(null);
    setGeneratingWords(wordsToBuild);
    setIsGenerating(true);

    const runStart = async () => {
      try {
        if (generationDelayMs > 0) {
          await new Promise<void>((resolve) => {
            genTimerRef.current = setTimeout(() => {
              genTimerRef.current = null;
              resolve();
            }, generationDelayMs);
          });
        }
        if (!mountedRef.current) return;
        await onStartRoundWithWords(wordsToBuild);
        if (mountedRef.current) {
          setIsGenerating(false);
        }
      } catch {
        if (mountedRef.current) {
          setIsGenerating(false);
          setGenerationError(
            isAr
              ? "تعذر إنشاء النص الجديد حالياً. حاول مرة أخرى."
              : "Could not build the new practice text right now. Please try again.",
          );
        }
      }
    };

    void runStart();
  }, [generationDelayMs, isAr, isGenerating, onStartRoundWithWords, sessionPaused]);

  // Escape key closes mastery dialog cleanly (acts like "No")
  useEffect(() => {
    if (!confirmMasteredOpen) return;
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key === "Escape") {
        event.preventDefault();
        setConfirmMasteredOpen(false);
      }
    };
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, [confirmMasteredOpen]);

  useRegisterSessionFooter(
    {
      backLabel: isAr ? "السابق" : "Back",
      onBack: onBackStep,
      backDisabled: isGenerating,
      primaryLabel: isAr
        ? `تدرّب على هذه الكلمات (${selectedWords.length})`
        : `Practice these words (${selectedWords.length})`,
      primaryDisabled: isGenerating,
      onPrimary: handlePrimaryPress,
      centerStat: isAr ? `${selectedWords.length} محددة` : `${selectedWords.length} selected`,
      modalOpen: sessionModalOpen || isGenerating || confirmMasteredOpen,
      hideArrowHint: true,
      onStepArrowNav: handleStepArrowNav,
    },
    [
      confirmMasteredOpen,
      handlePrimaryPress,
      handleStepArrowNav,
      isAr,
      isGenerating,
      onBackStep,
      selectedWords.length,
      sessionModalOpen,
    ],
  );

  const renderSlice = useCallback(
    (slice: PickPageSlice, _sliceIdx: number, className: string, fontStyle: CSSProperties) => {
      const para = paragraphs[slice.paraIdx];
      if (!para) return null;
      return (
        <VocabPickParagraph
          key={`${slice.paraIdx}-${slice.startTokenIdx}`}
          para={para}
          paraIdx={slice.paraIdx}
          startTokenIdx={slice.startTokenIdx}
          endTokenIdx={slice.endTokenIdx}
          className={className}
          fontStyle={fontStyle}
          onToggleWord={handleToggleWord}
          subscribeWord={subscribeWord}
          getWordSnapshot={getWordSnapshot}
        />
      );
    },
    [paragraphs, handleToggleWord, subscribeWord, getWordSnapshot],
  );

  const renderParagraph = useCallback(
    (para: PickParagraph, paraIdx: number, className: string, fontStyle: CSSProperties) => (
      <VocabPickParagraph
        key={para.id}
        para={para}
        paraIdx={paraIdx}
        startTokenIdx={0}
        endTokenIdx={para.tokens.length}
        className={className}
        fontStyle={fontStyle}
        onToggleWord={handleToggleWord}
        subscribeWord={subscribeWord}
        getWordSnapshot={getWordSnapshot}
      />
    ),
    [handleToggleWord, subscribeWord, getWordSnapshot],
  );

  return (
    <div
      ref={wrapperRef}
      data-testid="vocab-pick-words-root"
      dir="ltr"
      className="relative flex h-full min-h-0 w-full flex-col overflow-visible"
    >
      <PickWordsLiveRegion ref={liveRegionRef} />

      {generationError && (
        <div
          role="alert"
          className="mb-3 rounded-[14px] border border-[#ff6b6b]/40 bg-[#2a1214] px-4 py-2.5 text-center text-xs font-semibold text-[#ffb3b3]"
        >
          {generationError}
        </div>
      )}

      <div className="flex min-h-0 flex-1 flex-col gap-3 md:flex-row md:items-stretch md:gap-5">
        <div className="min-h-0 min-w-0 flex-1 flex flex-col">
          <StoryTextSurface
            ref={surfaceRef}
            paragraphs={paragraphs}
            layoutMode={layoutMode}
            textSizeLevel={effectiveSizeLevel}
            onChangeTextSizeLevel={(next) => onChangeTextSizeLevel(clampTextSizeLevel(next))}
            surfaceTestId="vocab-pick-words-text-surface"
            measureWordPadding={true}
            onPageChange={handlePageChange}
            onColumnWidthChange={setColumnWidthPx}
            renderSlice={renderSlice}
            renderParagraph={renderParagraph}
            bottomSlot={
              <PickWordsTray
                ref={trayHandleRef}
                selectedWords={selectedWords}
                reducedMotion={reducedMotion}
                columnWidthPx={columnWidthPx}
                onRemoveWord={handleRemoveFromTray}
                onReorderWords={handleReorderWords}
                onAnnounce={handleAnnounce}
                onAnimBusyChange={handleAnimBusyChange}
                onFindVisibleWordRect={handleFindVisibleWordRect}
                onStartDeferredUnhighlight={startDeferredUnhighlight}
                onStartHighlightFade={startHighlightFade}
                onEndDeferredUnhighlight={endDeferredUnhighlight}
              />
            }
          />
        </div>

        {/* Dedicated right-rail circular W toggle (visual guide for session-practiced words) */}
        <div className="flex shrink-0 items-center justify-end px-2 pb-1 md:flex-col md:justify-start md:px-0 md:pt-8">
          <button
            type="button"
            data-testid="vocab-pick-w-button"
            data-active={haloActive ? "true" : "false"}
            aria-pressed={haloActive}
            aria-label={
              isAr
                ? "إظهار أو إخفاء هالة الكلمات التي تدربت عليها في هذه الجلسة"
                : "Toggle halo on words practiced during this session"
            }
            onClick={() => {
              onToggleHalo();
              liveRegionRef.current?.announce(
                haloActive ? "Practiced word highlights hidden" : "Practiced word highlights shown",
              );
            }}
            className="dh-pick-w-btn focus-visible:outline-2 focus-visible:outline-offset-4 focus-visible:outline-[#2fd37a]"
          >
            <span aria-hidden="true" className="dh-pick-w-btn-core">
              W
            </span>
          </button>
        </div>
      </div>

      {/* Building a new practice text modal (shown when N > 0 selected) */}
      {isGenerating && (
        <div
          role="dialog"
          aria-modal="true"
          aria-label="Building a new practice text"
          data-testid="vocab-pick-generating-modal"
          className="fixed inset-0 z-50 flex items-center justify-center bg-[#0a090a]/80 p-4"
        >
          <div className="w-full max-w-md rounded-[22px] border border-[#2e292b] bg-[#141213] px-7 py-8 text-center shadow-2xl">
            <div className="mx-auto mb-5 flex size-12 items-center justify-center">
              <div className="relative size-11">
                <span
                  aria-hidden="true"
                  className="absolute inset-0 rounded-full border-[3.5px] border-[#272426]"
                />
                <span
                  aria-hidden="true"
                  className="dh-pick-spinner-arc absolute inset-0 rounded-full border-[3.5px] border-transparent border-r-[#2fd37a] border-t-[#2fd37a]"
                />
              </div>
            </div>

            <h2 className="text-xl font-extrabold text-[#ffffff]">
              {isAr ? "جارٍ بناء نص تدريبي جديد" : "Building a new practice text"}
            </h2>
            <p className="mt-1.5 text-sm text-[#a8a2a3]">
              {isAr
                ? "كلماتك مكررة بشكل طبيعي في قصة قصيرة"
                : "Your words, repeated naturally in a short story"}
            </p>

            {generatingWords.length > 0 && (
              <div className="mt-5 flex flex-wrap items-center justify-center gap-2">
                {generatingWords.map((word) => (
                  <span
                    key={word}
                    className="inline-flex h-8 items-center rounded-full bg-[#2fd37a] px-3.5 text-xs font-extrabold text-[#06150d]"
                  >
                    {word}
                  </span>
                ))}
              </div>
            )}
          </div>
        </div>
      )}

      {/* Mastery Confirmation Modal (shown ONLY when 0 words selected) */}
      {confirmMasteredOpen && (
        <div
          role="dialog"
          aria-modal="true"
          aria-label="Mastery confirmation"
          data-testid="vocab-pick-mastered-modal"
          onClick={(e) => {
            if (e.target === e.currentTarget) {
              setConfirmMasteredOpen(false);
            }
          }}
          className="fixed inset-0 z-50 flex items-center justify-center bg-[#0a090a]/80 p-4"
        >
          <div
            dir={isAr ? "rtl" : "ltr"}
            className="w-full max-w-[440px] rounded-[22px] border border-[#2e292b] bg-[#141213] px-7 py-7 text-center shadow-2xl"
          >
            <h2
              className={`text-lg font-extrabold text-[#ffffff] sm:text-xl ${isAr ? "dh-ar" : ""}`}
            >
              {isAr
                ? "هل تشعر أنك أتقنت هذه الكلمات؟"
                : "Do you feel you have mastered these words?"}
            </h2>

            <div className="mt-6 flex items-center justify-center gap-3">
              <button
                type="button"
                data-testid="vocab-pick-mastered-yes"
                onClick={() => {
                  setConfirmMasteredOpen(false);
                  onConfirmMastered();
                }}
                className="min-h-[44px] min-w-[116px] cursor-pointer rounded-full bg-[#2fd37a] px-6 text-sm font-extrabold text-[#06150d] shadow-[0_0_24px_rgba(47,211,122,0.4)] hover:brightness-105 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#2fd37a]"
              >
                {isAr ? "نعم" : "Yes"}
              </button>

              <button
                type="button"
                data-testid="vocab-pick-mastered-no"
                onClick={() => setConfirmMasteredOpen(false)}
                className="min-h-[44px] min-w-[116px] cursor-pointer rounded-full border border-[#302b2d] bg-[#1d1a1b] px-6 text-sm font-extrabold text-[#f4f1f0] hover:border-[#524b4e] focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#2fd37a]"
              >
                {isAr ? "لا" : "No"}
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
