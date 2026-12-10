import {
  useCallback,
  useEffect,
  useLayoutEffect,
  useMemo,
  useRef,
  useState,
  type PointerEvent as ReactPointerEvent,
  type TouchEvent as ReactTouchEvent,
} from "react";
import type {
  ConnectedReadingArtifact,
  OxfordVocabularyEntry,
  VocabCefrLevel,
} from "@/lib/simple/vocab-stage/schemas";
import type { ReadingSentenceItem } from "@/lib/simple/vocab-stage/engine";
import type { MotionSetting, StoryPart } from "@/lib/simple/schemas";
import type { UiLang } from "@/content/simple/ui-strings";
import { createTypistStateFromBuffer } from "@/lib/simple/inline-typist";
import { createPhraseSpeaker, type PhraseSpeaker } from "@/lib/simple/phrase-speaker";
import { REDUCED_MOTION_FADE_MS, resolveIsReducedMotion } from "@/lib/simple/motion";
import { useSimpleStoreSelector } from "@/lib/simple/store/useSimpleStore";
import { parseWritePhrase, resolveWriteArabicSelection } from "@/lib/simple/write-helpers";
import { StoryCoverCard } from "@/components/simple/stage/StoryCoverCard";
import {
  InlineTextTypist,
  createTypistMetricsBus,
} from "@/components/simple/stage/InlineTextTypist";

const WRITE_TRANSITION_DURATION_MS = 450;
const LONG_PRESS_MS = 400;
const TOUCH_MOVE_CANCEL_PX = 8;
const SWIPE_THRESHOLD_PX = 40;
const WHEEL_THRESHOLD_PX = 40;
const WHEEL_COOLDOWN_MS = 550;
const WHEEL_RESET_IDLE_MS = 240;
const DOUBLE_TAP_WINDOW_MS = 280;
const DOUBLE_TAP_TOLERANCE_PX = 24;

type TransitionDirection = "forward" | "backward";

interface WriteTransitionState {
  id: number;
  direction: TransitionDirection;
  outgoingIndex: number;
  outgoingText: string;
  outgoingMatchedLen: number;
  outgoingWrongTail: string;
  outgoingCompleted: boolean;
}

interface TranslationCardState {
  text: string;
  phraseIndex: number;
}

interface TapRecord {
  time: number;
  x: number;
  y: number;
  wordIdx: number;
}

interface ActivePointerGesture {
  mode: "mouse" | "touch";
  pointerId: number;
  startX: number;
  startY: number;
  inPhrase: boolean;
  startWordIdx: number | null;
  longPressFired: boolean;
  movedOver8Px: boolean;
  isDragging: boolean;
  baseSelection: Set<number>;
}

function isModalOrPopoverOpen(): boolean {
  if (typeof document === "undefined") return false;
  return Boolean(
    document.querySelector(
      '[role="dialog"], [aria-modal="true"], [data-radix-popper-content-wrapper]',
    ),
  );
}

function isBlockingUpDownKeyTarget(target: EventTarget | null): boolean {
  if (!(target instanceof Element)) return false;
  if (target.hasAttribute("data-dh-typist-proxy")) return false;
  const tag = target.tagName.toUpperCase();
  if (tag === "INPUT" || tag === "TEXTAREA" || tag === "SELECT") return true;
  if (target instanceof HTMLElement && target.isContentEditable) return true;
  if (target.closest('[role="textbox"], [role="slider"]')) return true;
  return false;
}

interface VocabStepWritingAProps {
  cefr: VocabCefrLevel;
  reading: ConnectedReadingArtifact;
  entries?: readonly OxfordVocabularyEntry[];
  sentences: readonly ReadingSentenceItem[];
  sentenceIdx: number;
  completedSentenceIds: ReadonlySet<string>;
  lang: UiLang;
  showArabicHelp: boolean;
  audioSpeed?: number;
  sessionPaused?: boolean;
  motion?: MotionSetting;
  phraseSpeaker?: PhraseSpeaker;
  onTypingStateChange?: (typing: boolean) => void;
  onJumpSentence?: (idx: number) => void;
  onCompleteSentence: (sentence: ReadingSentenceItem) => void;
  onAdvanceSentence: () => void;
}

export function VocabStepWritingA({
  cefr,
  reading,
  entries = [],
  sentences,
  sentenceIdx,
  completedSentenceIds,
  lang,
  showArabicHelp,
  audioSpeed = 1,
  sessionPaused = false,
  motion = "always",
  phraseSpeaker: injectedSpeaker,
  onTypingStateChange,
  onJumpSentence,
  onCompleteSentence,
  onAdvanceSentence,
}: VocabStepWritingAProps) {
  const isAr = lang === "ar";
  const effectiveMyWords = useSimpleStoreSelector((s) => s.myWords);

  const safeIdx = Math.max(0, Math.min(Math.max(0, sentences.length - 1), sentenceIdx));
  const current = useMemo(
    () =>
      sentences[safeIdx] ?? {
        id: "fallback-s1",
        text: reading.paragraphs[0]?.text ?? "",
        arabic: reading.paragraphs[0]?.arabic ?? "",
      },
    [reading.paragraphs, safeIdx, sentences],
  );
  const isDone = completedSentenceIds.has(current.id);

  const coverStory: StoryPart = useMemo(
    () => ({
      id: reading.cacheKey,
      storyId: reading.cacheKey,
      partNumber: 1,
      title: isAr ? reading.titleAr : reading.titleEn,
      level: cefr,
      audioUrl: null,
      coverUrl: null,
      durationSec: null,
      sentences: (sentences.length > 0 ? sentences : [current]).map((s) => ({
        text: s.text,
        startMs: null,
        endMs: null,
        newWords: [],
        arabic: s.arabic,
      })),
      pages: [],
      writingQuestions: [],
      speakingPrompt: "",
      grammarStageId: 1,
    }),
    [cefr, current, isAr, reading.cacheKey, reading.titleAr, reading.titleEn, sentences],
  );

  const [transition, setTransition] = useState<WriteTransitionState | null>(null);
  const [selectedWordIndices, setSelectedWordIndices] = useState<Set<number>>(() => new Set());
  const [translationCard, setTranslationCard] = useState<TranslationCardState | null>(null);
  const [cardLayoutPos, setCardLayoutPos] = useState<{
    leftPx: number;
    topPx: number;
    positioned: boolean;
  }>({ leftPx: 0, topPx: 0, positioned: false });

  const rootRef = useRef<HTMLDivElement | null>(null);
  const clipRef = useRef<HTMLDivElement | null>(null);
  const activePhraseRef = useRef<HTMLDivElement | null>(null);
  const arCardRef = useRef<HTMLDivElement | null>(null);

  const metricsBus = useMemo(() => createTypistMetricsBus(), []);
  const phraseBufferMapRef = useRef<Map<number, string>>(new Map());
  const lastIdxRef = useRef<number>(safeIdx);
  const transitionIdRef = useRef(0);
  const transitionTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);

  const activeIndexRef = useRef(safeIdx);
  activeIndexRef.current = safeIdx;
  const selectedWordIndicesRef = useRef(selectedWordIndices);
  selectedWordIndicesRef.current = selectedWordIndices;
  const translationCardRef = useRef(translationCard);
  translationCardRef.current = translationCard;

  const longPressTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const singleClickTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const wheelCooldownTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const wheelCooldownActiveRef = useRef(false);
  const wheelAccumRef = useRef(0);
  const lastWheelAtRef = useRef(0);
  const lastTapRef = useRef<TapRecord | null>(null);
  const gestureRef = useRef<ActivePointerGesture | null>(null);
  const lastTouchPointerAtRef = useRef(0);
  const fallbackTouchRef = useRef<{
    startX: number;
    startY: number;
    startWordIdx: number | null;
    inPhrase: boolean;
    longPressFired: boolean;
    movedOver8Px: boolean;
    baseSelection: Set<number>;
  } | null>(null);

  const mountedRef = useRef(true);
  const audioSpeedRef = useRef(audioSpeed);
  audioSpeedRef.current = audioSpeed;
  const sessionPausedRef = useRef(sessionPaused);
  sessionPausedRef.current = sessionPaused;

  const ownedSpeakerRef = useRef<PhraseSpeaker | null>(null);
  const getSpeaker = useCallback((): PhraseSpeaker => {
    if (injectedSpeaker) return injectedSpeaker;
    if (!ownedSpeakerRef.current) {
      ownedSpeakerRef.current = createPhraseSpeaker();
    }
    return ownedSpeakerRef.current;
  }, [injectedSpeaker]);

  const speakerRef = useRef<PhraseSpeaker | null>(null);
  speakerRef.current = getSpeaker();

  const clearTransitionTimer = useCallback(() => {
    if (transitionTimerRef.current !== null) {
      clearTimeout(transitionTimerRef.current);
      transitionTimerRef.current = null;
    }
  }, []);

  const clearLongPressTimer = useCallback(() => {
    if (longPressTimerRef.current !== null) {
      clearTimeout(longPressTimerRef.current);
      longPressTimerRef.current = null;
    }
  }, []);

  const clearSingleClickTimer = useCallback(() => {
    if (singleClickTimerRef.current !== null) {
      clearTimeout(singleClickTimerRef.current);
      singleClickTimerRef.current = null;
    }
  }, []);

  const clearSelectionAndCard = useCallback(() => {
    clearSingleClickTimer();
    lastTapRef.current = null;
    setSelectedWordIndices((prev) => (prev.size === 0 ? prev : new Set()));
    setTranslationCard(null);
  }, [clearSingleClickTimer]);

  const speakSentenceAtIndex = useCallback(
    (idx: number) => {
      if (sessionPausedRef.current) return;
      const item = sentences[idx];
      if (!item?.text) return;
      getSpeaker().speak({
        text: item.text,
        startMs: null,
        endMs: null,
        audioUrl: null,
        rate: audioSpeedRef.current,
      });
    },
    [getSpeaker, sentences],
  );

  // Initial mount audio & strict unmount cleanup
  useEffect(() => {
    mountedRef.current = true;
    const spk = getSpeaker();
    speakerRef.current = spk;
    if (!sessionPausedRef.current) {
      speakSentenceAtIndex(activeIndexRef.current);
    }
    return () => {
      mountedRef.current = false;
      clearTransitionTimer();
      clearLongPressTimer();
      clearSingleClickTimer();
      if (wheelCooldownTimerRef.current !== null) {
        clearTimeout(wheelCooldownTimerRef.current);
        wheelCooldownTimerRef.current = null;
      }
      spk.cancel();
      if (!injectedSpeaker && ownedSpeakerRef.current) {
        ownedSpeakerRef.current.destroy();
        ownedSpeakerRef.current = null;
      }
      onTypingStateChange?.(false);
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [getSpeaker, injectedSpeaker]);

  // Cancel active speaker whenever session pauses
  useEffect(() => {
    if (sessionPaused) {
      speakerRef.current?.cancel();
    }
  }, [sessionPaused]);

  // Sync Arabic card when header AR toggle changes on writing_a
  const prevShowArHelpRef = useRef(showArabicHelp);
  useEffect(() => {
    if (prevShowArHelpRef.current === showArabicHelp) return;
    prevShowArHelpRef.current = showArabicHelp;
    if (!showArabicHelp) {
      clearSelectionAndCard();
      return;
    }
    const parsed = parseWritePhrase(current.text);
    const allIndices = new Set(parsed.words.map((w) => w.wordIndex));
    setSelectedWordIndices(allIndices);
    if (current.arabic) {
      setCardLayoutPos({ leftPx: 0, topPx: 0, positioned: false });
      setTranslationCard({ text: current.arabic, phraseIndex: safeIdx });
    }
  }, [clearSelectionAndCard, current.arabic, current.text, safeIdx, showArabicHelp]);

  // Synchronous-friendly vertical slide transition when parent sentenceIdx updates:
  // Keeps Next clicks fast and deterministic while sliding outgoing layer cleanly over 450ms (150ms reduced).
  useLayoutEffect(() => {
    const prevIdx = lastIdxRef.current;
    if (prevIdx === safeIdx) return;
    lastIdxRef.current = safeIdx;

    clearLongPressTimer();
    clearSelectionAndCard();
    speakerRef.current?.cancel();

    const snap = metricsBus.getSnapshot();
    phraseBufferMapRef.current.set(prevIdx, snap.buffer);

    const prevSentence = sentences[prevIdx];
    if (prevSentence) {
      const restored = createTypistStateFromBuffer(prevSentence.text, snap.buffer, {
        lenientPunctuation: true,
      });
      const outgoingCompleted = restored.isComplete || completedSentenceIds.has(prevSentence.id);
      const direction: TransitionDirection = safeIdx > prevIdx ? "forward" : "backward";
      const nextId = transitionIdRef.current + 1;
      transitionIdRef.current = nextId;

      setTransition({
        id: nextId,
        direction,
        outgoingIndex: prevIdx,
        outgoingText: prevSentence.text,
        outgoingMatchedLen: outgoingCompleted
          ? Array.from(prevSentence.text).length
          : restored.matchedLength,
        outgoingWrongTail: restored.wrongTail,
        outgoingCompleted,
      });

      const reduced = resolveIsReducedMotion({ motion, element: rootRef.current });
      const durationMs = reduced ? REDUCED_MOTION_FADE_MS : WRITE_TRANSITION_DURATION_MS;

      clearTransitionTimer();
      transitionTimerRef.current = setTimeout(() => {
        transitionTimerRef.current = null;
        if (!mountedRef.current || transitionIdRef.current !== nextId) return;
        setTransition(null);
      }, durationMs);
    }

    speakSentenceAtIndex(safeIdx);
  }, [
    clearLongPressTimer,
    clearSelectionAndCard,
    clearTransitionTimer,
    completedSentenceIds,
    metricsBus,
    motion,
    safeIdx,
    sentences,
    speakSentenceAtIndex,
  ]);

  const navigatePhrase = useCallback(
    (delta: -1 | 1) => {
      if (sessionPausedRef.current || !onJumpSentence) return;
      const from = activeIndexRef.current;
      const to = Math.max(0, Math.min(Math.max(0, sentences.length - 1), from + delta));
      if (to === from) return;
      onJumpSentence(to);
    },
    [onJumpSentence, sentences.length],
  );

  // Keyboard ArrowUp / ArrowDown navigation + Escape to clear selection/translation
  useEffect(() => {
    if (typeof window === "undefined") return;
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key === "Escape") {
        if (selectedWordIndicesRef.current.size > 0 || translationCardRef.current !== null) {
          event.preventDefault();
          clearSelectionAndCard();
        }
        return;
      }

      if (event.ctrlKey || event.altKey || event.metaKey || event.shiftKey) return;
      if (event.key !== "ArrowDown" && event.key !== "ArrowUp") return;
      if (sessionPausedRef.current || isModalOrPopoverOpen()) return;
      if (isBlockingUpDownKeyTarget(event.target)) return;

      event.preventDefault();
      navigatePhrase(event.key === "ArrowDown" ? 1 : -1);
    };

    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, [clearSelectionAndCard, navigatePhrase]);

  // Document pointerdown outside phrase clears selection & closes card
  useEffect(() => {
    if (typeof document === "undefined") return;
    const onDocPointerDown = (event: PointerEvent) => {
      if (selectedWordIndicesRef.current.size === 0 && translationCardRef.current === null) {
        return;
      }
      const target = event.target as Node | null;
      if (target && arCardRef.current?.contains(target)) {
        return;
      }
      if (target && activePhraseRef.current?.contains(target)) {
        return;
      }
      clearSelectionAndCard();
    };

    document.addEventListener("pointerdown", onDocPointerDown);
    return () => document.removeEventListener("pointerdown", onDocPointerDown);
  }, [clearSelectionAndCard]);

  // Mouse wheel navigation over the Write stage area
  useEffect(() => {
    const el = rootRef.current;
    if (!el) return;

    const onWheel = (event: WheelEvent) => {
      if (sessionPausedRef.current || isModalOrPopoverOpen()) return;
      event.preventDefault();
      if (wheelCooldownActiveRef.current) {
        wheelAccumRef.current = 0;
        return;
      }
      if (Math.abs(event.deltaY) < 0.5) return;

      const now = Date.now();
      if (
        now - lastWheelAtRef.current > WHEEL_RESET_IDLE_MS ||
        wheelAccumRef.current * event.deltaY < 0
      ) {
        wheelAccumRef.current = 0;
      }
      lastWheelAtRef.current = now;
      wheelAccumRef.current += event.deltaY;

      if (Math.abs(wheelAccumRef.current) >= WHEEL_THRESHOLD_PX) {
        const delta: -1 | 1 = wheelAccumRef.current > 0 ? 1 : -1;
        wheelAccumRef.current = 0;
        wheelCooldownActiveRef.current = true;
        if (wheelCooldownTimerRef.current !== null) {
          clearTimeout(wheelCooldownTimerRef.current);
        }
        wheelCooldownTimerRef.current = setTimeout(() => {
          wheelCooldownTimerRef.current = null;
          wheelCooldownActiveRef.current = false;
        }, WHEEL_COOLDOWN_MS);
        navigatePhrase(delta);
      }
    };

    el.addEventListener("wheel", onWheel, { passive: false });
    return () => el.removeEventListener("wheel", onWheel);
  }, [navigatePhrase]);

  const currentParsedWords = useMemo(() => parseWritePhrase(current.text).words, [current.text]);

  const findWordIndexAtPoint = useCallback(
    (clientX: number, clientY: number, fallbackTarget?: EventTarget | null): number | null => {
      if (
        typeof document !== "undefined" &&
        typeof document.elementFromPoint === "function" &&
        (clientX !== 0 || clientY !== 0)
      ) {
        const hit = document.elementFromPoint(clientX, clientY);
        const wordEl = hit?.closest?.("[data-write-word-idx]");
        if (wordEl && activePhraseRef.current?.contains(wordEl)) {
          const idx = Number(wordEl.getAttribute("data-write-word-idx"));
          if (Number.isFinite(idx)) return idx;
        }
        if (activePhraseRef.current) {
          const allWords = activePhraseRef.current.querySelectorAll("[data-write-word-idx]");
          for (const node of allWords) {
            const rect = node.getBoundingClientRect();
            if (
              rect.width > 0 &&
              rect.height > 0 &&
              clientX >= rect.left - 2 &&
              clientX <= rect.right + 2 &&
              clientY >= rect.top - 4 &&
              clientY <= rect.bottom + 4
            ) {
              const idx = Number(node.getAttribute("data-write-word-idx"));
              if (Number.isFinite(idx)) return idx;
            }
          }
        }
      }
      if (fallbackTarget instanceof Element) {
        const wordEl = fallbackTarget.closest("[data-write-word-idx]");
        if (wordEl && activePhraseRef.current?.contains(wordEl)) {
          const idx = Number(wordEl.getAttribute("data-write-word-idx"));
          if (Number.isFinite(idx)) return idx;
        }
      }
      return null;
    },
    [],
  );

  const openArabicTranslation = useCallback(
    (indicesSet: ReadonlySet<number>) => {
      if (indicesSet.size === 0 || currentParsedWords.length === 0) {
        setTranslationCard(null);
        return;
      }

      const orderedSelected = currentParsedWords.filter((w) => indicesSet.has(w.wordIndex));
      if (orderedSelected.length === 0) {
        setTranslationCard(null);
        return;
      }

      if (orderedSelected.length === currentParsedWords.length && current.arabic) {
        setCardLayoutPos({ leftPx: 0, topPx: 0, positioned: false });
        setTranslationCard({ text: current.arabic, phraseIndex: activeIndexRef.current });
        return;
      }

      // Check Oxford session entries first, then fall back to static stage dictionary lookup
      const resolvedParts: string[] = [];
      for (const token of orderedSelected) {
        const oxMatch = entries.find(
          (e) =>
            e.word.toLowerCase() === token.cleanWord ||
            e.acceptedForms.some((f) => f.toLowerCase() === token.cleanWord),
        );
        if (oxMatch?.arabicTranslation) {
          resolvedParts.push(oxMatch.arabicTranslation);
          continue;
        }
        const singleRes = resolveWriteArabicSelection({
          selectedWordIndices: new Set([token.wordIndex]),
          words: currentParsedWords,
          sentenceText: current.text,
          sentenceArabic: current.arabic || null,
          myWords: effectiveMyWords,
        });
        if (singleRes) {
          resolvedParts.push(singleRes);
        }
      }

      const finalText =
        resolvedParts.length > 0 ? resolvedParts.join(" · ") : current.arabic || null;
      if (!finalText) {
        setTranslationCard(null);
        return;
      }

      setCardLayoutPos({ leftPx: 0, topPx: 0, positioned: false });
      setTranslationCard({
        text: finalText,
        phraseIndex: activeIndexRef.current,
      });
    },
    [current.arabic, current.text, currentParsedWords, effectiveMyWords, entries],
  );

  const applyRangeSelection = useCallback(
    (base: ReadonlySet<number>, startWordIdx: number, endWordIdx: number) => {
      const next = new Set(base);
      const lo = Math.min(startWordIdx, endWordIdx);
      const hi = Math.max(startWordIdx, endWordIdx);
      for (let i = lo; i <= hi; i += 1) {
        next.add(i);
      }
      setSelectedWordIndices(next);
    },
    [],
  );

  const handleTapOrClickInPhrase = useCallback(
    (wordIdx: number | null, clientX: number, clientY: number) => {
      const now = Date.now();
      const prevTap = lastTapRef.current;

      if (
        wordIdx !== null &&
        prevTap !== null &&
        prevTap.wordIdx === wordIdx &&
        now - prevTap.time <= DOUBLE_TAP_WINDOW_MS &&
        Math.hypot(clientX - prevTap.x, clientY - prevTap.y) <= DOUBLE_TAP_TOLERANCE_PX
      ) {
        clearSingleClickTimer();
        lastTapRef.current = null;
        const alreadySelected = selectedWordIndicesRef.current.has(wordIdx);
        if (alreadySelected) {
          openArabicTranslation(selectedWordIndicesRef.current);
        } else {
          setTranslationCard(null);
          setSelectedWordIndices((prev) => {
            const next = new Set(prev);
            next.add(wordIdx);
            return next;
          });
        }
        return;
      }

      lastTapRef.current = wordIdx !== null ? { time: now, x: clientX, y: clientY, wordIdx } : null;

      if (selectedWordIndicesRef.current.size > 0 || translationCardRef.current !== null) {
        clearSingleClickTimer();
        singleClickTimerRef.current = setTimeout(() => {
          singleClickTimerRef.current = null;
          if (mountedRef.current) {
            clearSelectionAndCard();
          }
        }, DOUBLE_TAP_WINDOW_MS);
      }
    },
    [clearSelectionAndCard, clearSingleClickTimer, openArabicTranslation],
  );

  const handleRootPointerDown = useCallback(
    (e: ReactPointerEvent<HTMLDivElement>) => {
      if (sessionPausedRef.current) return;
      if (e.target instanceof Node && arCardRef.current?.contains(e.target)) return;
      if (e.pointerType === "mouse" && e.button !== 0) return;

      const isTouch = e.pointerType === "touch";
      if (isTouch) {
        lastTouchPointerAtRef.current = Date.now();
      }

      const cx = Number.isFinite(e.clientX) ? e.clientX : 0;
      const cy = Number.isFinite(e.clientY) ? e.clientY : 0;

      const inPhrase = Boolean(
        e.target instanceof Node && activePhraseRef.current?.contains(e.target),
      );
      const wordIdx = inPhrase ? findWordIndexAtPoint(cx, cy, e.target) : null;

      clearLongPressTimer();
      const gesture: ActivePointerGesture = {
        mode: isTouch ? "touch" : "mouse",
        pointerId: e.pointerId,
        startX: cx,
        startY: cy,
        inPhrase,
        startWordIdx: wordIdx,
        longPressFired: false,
        movedOver8Px: false,
        isDragging: false,
        baseSelection: new Set(selectedWordIndicesRef.current),
      };
      gestureRef.current = gesture;

      if (isTouch && inPhrase && wordIdx !== null) {
        longPressTimerRef.current = setTimeout(() => {
          longPressTimerRef.current = null;
          if (!mountedRef.current || gestureRef.current !== gesture) return;
          gesture.longPressFired = true;
          clearSingleClickTimer();
          lastTapRef.current = null;
          setTranslationCard(null);
          applyRangeSelection(gesture.baseSelection, wordIdx, wordIdx);
        }, LONG_PRESS_MS);
      }
    },
    [applyRangeSelection, clearLongPressTimer, clearSingleClickTimer, findWordIndexAtPoint],
  );

  const handleRootPointerMove = useCallback(
    (e: ReactPointerEvent<HTMLDivElement>) => {
      const g = gestureRef.current;
      if (!g || g.pointerId !== e.pointerId) return;

      const cx = Number.isFinite(e.clientX) ? e.clientX : 0;
      const cy = Number.isFinite(e.clientY) ? e.clientY : 0;
      const dx = cx - g.startX;
      const dy = cy - g.startY;

      if (g.mode === "touch") {
        if (!g.longPressFired) {
          if (Math.abs(dy) > TOUCH_MOVE_CANCEL_PX || Math.hypot(dx, dy) > TOUCH_MOVE_CANCEL_PX) {
            g.movedOver8Px = true;
            clearLongPressTimer();
          }
          return;
        }
        if (g.startWordIdx !== null) {
          const hoverWord = findWordIndexAtPoint(cx, cy, e.target);
          if (hoverWord !== null) {
            applyRangeSelection(g.baseSelection, g.startWordIdx, hoverWord);
          }
        }
        return;
      }

      if (g.inPhrase && g.startWordIdx !== null && (g.isDragging || Math.hypot(dx, dy) > 4)) {
        g.isDragging = true;
        clearSingleClickTimer();
        lastTapRef.current = null;
        setTranslationCard(null);
        const hoverWord = findWordIndexAtPoint(cx, cy, e.target);
        if (hoverWord !== null) {
          applyRangeSelection(g.baseSelection, g.startWordIdx, hoverWord);
        }
      }
    },
    [applyRangeSelection, clearLongPressTimer, clearSingleClickTimer, findWordIndexAtPoint],
  );

  const handleRootPointerUp = useCallback(
    (e: ReactPointerEvent<HTMLDivElement>) => {
      clearLongPressTimer();
      const g = gestureRef.current;
      if (!g || g.pointerId !== e.pointerId) return;
      gestureRef.current = null;

      const cx = Number.isFinite(e.clientX) ? e.clientX : 0;
      const cy = Number.isFinite(e.clientY) ? e.clientY : 0;

      if (g.mode === "touch") {
        if (g.longPressFired) {
          return;
        }
        const dy = g.startY - cy;
        const dx = g.startX - cx;
        if (Math.abs(dy) >= SWIPE_THRESHOLD_PX && Math.abs(dy) > Math.abs(dx)) {
          navigatePhrase(dy > 0 ? 1 : -1);
          return;
        }
        if (!g.movedOver8Px && g.inPhrase) {
          handleTapOrClickInPhrase(g.startWordIdx, cx, cy);
        }
        return;
      }

      if (g.isDragging) {
        return;
      }
      if (g.inPhrase) {
        handleTapOrClickInPhrase(g.startWordIdx, cx, cy);
      }
    },
    [clearLongPressTimer, handleTapOrClickInPhrase, navigatePhrase],
  );

  const handleRootPointerCancel = useCallback(() => {
    clearLongPressTimer();
    gestureRef.current = null;
  }, [clearLongPressTimer]);

  const handleRootTouchStart = useCallback(
    (e: ReactTouchEvent<HTMLDivElement>) => {
      if (Date.now() - lastTouchPointerAtRef.current < 80) return;
      if (sessionPausedRef.current) return;
      const t = e.touches[0];
      if (!t) return;
      if (e.target instanceof Node && arCardRef.current?.contains(e.target)) return;

      const inPhrase = Boolean(
        e.target instanceof Node && activePhraseRef.current?.contains(e.target),
      );
      const wordIdx = inPhrase ? findWordIndexAtPoint(t.clientX, t.clientY, e.target) : null;
      const touchState = {
        startX: t.clientX,
        startY: t.clientY,
        startWordIdx: wordIdx,
        inPhrase,
        longPressFired: false,
        movedOver8Px: false,
        baseSelection: new Set(selectedWordIndicesRef.current),
      };
      fallbackTouchRef.current = touchState;

      if (inPhrase && wordIdx !== null) {
        clearLongPressTimer();
        longPressTimerRef.current = setTimeout(() => {
          longPressTimerRef.current = null;
          if (!mountedRef.current || fallbackTouchRef.current !== touchState) return;
          touchState.longPressFired = true;
          clearSingleClickTimer();
          lastTapRef.current = null;
          setTranslationCard(null);
          applyRangeSelection(touchState.baseSelection, wordIdx, wordIdx);
        }, LONG_PRESS_MS);
      }
    },
    [applyRangeSelection, clearLongPressTimer, clearSingleClickTimer, findWordIndexAtPoint],
  );

  const handleRootTouchMove = useCallback(
    (e: ReactTouchEvent<HTMLDivElement>) => {
      if (Date.now() - lastTouchPointerAtRef.current < 80) return;
      const g = fallbackTouchRef.current;
      const t = e.touches[0];
      if (!g || !t) return;

      const dx = t.clientX - g.startX;
      const dy = t.clientY - g.startY;
      if (!g.longPressFired) {
        if (Math.abs(dy) > TOUCH_MOVE_CANCEL_PX || Math.hypot(dx, dy) > TOUCH_MOVE_CANCEL_PX) {
          g.movedOver8Px = true;
          clearLongPressTimer();
        }
        return;
      }
      if (g.startWordIdx !== null) {
        const hoverWord = findWordIndexAtPoint(t.clientX, t.clientY);
        if (hoverWord !== null) {
          applyRangeSelection(g.baseSelection, g.startWordIdx, hoverWord);
        }
      }
    },
    [applyRangeSelection, clearLongPressTimer, findWordIndexAtPoint],
  );

  const handleRootTouchEnd = useCallback(
    (e: ReactTouchEvent<HTMLDivElement>) => {
      if (Date.now() - lastTouchPointerAtRef.current < 80) return;
      clearLongPressTimer();
      const g = fallbackTouchRef.current;
      fallbackTouchRef.current = null;
      if (!g) return;
      if (g.longPressFired) return;

      const t = e.changedTouches[0];
      if (!t) return;
      const dy = g.startY - t.clientY;
      const dx = g.startX - t.clientX;
      if (Math.abs(dy) >= SWIPE_THRESHOLD_PX && Math.abs(dy) > Math.abs(dx)) {
        navigatePhrase(dy > 0 ? 1 : -1);
        return;
      }
      if (!g.movedOver8Px && g.inPhrase) {
        handleTapOrClickInPhrase(g.startWordIdx, t.clientX, t.clientY);
      }
    },
    [clearLongPressTimer, handleTapOrClickInPhrase, navigatePhrase],
  );

  // Position Arabic translation card centered above selection
  useLayoutEffect(() => {
    if (!translationCard || !activePhraseRef.current || !arCardRef.current) return;

    const selectedNodes = Array.from(
      activePhraseRef.current.querySelectorAll('[data-write-word-idx][data-selected="true"]'),
    );
    if (selectedNodes.length === 0) return;

    let minLeft = Infinity;
    let maxRight = -Infinity;
    let minTop = Infinity;
    let maxBottom = -Infinity;
    for (const node of selectedNodes) {
      const r = node.getBoundingClientRect();
      if (r.width === 0 && r.height === 0) continue;
      if (r.left < minLeft) minLeft = r.left;
      if (r.right > maxRight) maxRight = r.right;
      if (r.top < minTop) minTop = r.top;
      if (r.bottom > maxBottom) maxBottom = r.bottom;
    }

    if (!Number.isFinite(minLeft)) {
      setCardLayoutPos({ leftPx: 0, topPx: 0, positioned: false });
      return;
    }

    const cardRect = arCardRef.current.getBoundingClientRect();
    const cardW = cardRect.width > 0 ? cardRect.width : 240;
    const cardH = cardRect.height > 0 ? cardRect.height : 48;
    const vw = typeof window !== "undefined" ? window.innerWidth : 1280;
    const vh = typeof window !== "undefined" ? window.innerHeight : 720;

    const rawCenter = (minLeft + maxRight) / 2;
    const minCenter = Math.min(vw / 2, cardW / 2 + 12);
    const maxCenter = Math.max(vw / 2, vw - cardW / 2 - 12);
    const clampedCenter = Math.max(minCenter, Math.min(maxCenter, rawCenter));
    const leftPx = clampedCenter - cardW / 2;

    const aboveTop = minTop - cardH - 10;
    const topPx =
      aboveTop >= 64 ? aboveTop : Math.max(12, Math.min(vh - cardH - 12, maxBottom + 10));

    setCardLayoutPos({ leftPx, topPx, positioned: true });
  }, [translationCard, selectedWordIndices, safeIdx]);

  const isTransitioning = Boolean(transition);
  const typistKey = `vocab-write-sentence-${safeIdx}`;
  const initialBufferForActive = isDone
    ? current.text
    : (phraseBufferMapRef.current.get(safeIdx) ?? "");
  const writeTextClassName =
    "text-[clamp(22px,5vw,30px)] lg:text-[32px] font-extrabold leading-[1.55] lg:leading-[53px] tracking-[-0.01em]";

  return (
    <div
      ref={rootRef}
      data-testid="vocab-writing-a-root"
      onPointerDown={handleRootPointerDown}
      onPointerMove={handleRootPointerMove}
      onPointerUp={handleRootPointerUp}
      onPointerCancel={handleRootPointerCancel}
      onTouchStart={handleRootTouchStart}
      onTouchMove={handleRootTouchMove}
      onTouchEnd={handleRootTouchEnd}
      style={{ touchAction: "none" }}
      className="mx-auto flex h-full min-h-0 w-full flex-col justify-center overflow-hidden lg:px-4 min-[1400px]:px-[58px]"
    >
      <div className="grid min-h-0 w-full grid-cols-1 grid-rows-[auto_minmax(0,1fr)] items-center gap-5 lg:grid-cols-[244px_minmax(0,1fr)] lg:grid-rows-[minmax(0,1fr)] lg:gap-7">
        <div
          data-testid="write-cover-slot"
          className="flex w-full shrink-0 justify-center lg:w-[244px]"
        >
          <StoryCoverCard story={coverStory} uiLang={lang} variant="write" />
        </div>

        <div
          ref={clipRef}
          data-testid="write-phrase-clip"
          className="relative flex min-h-[220px] w-full flex-1 flex-col items-center justify-start overflow-hidden lg:h-[460px] lg:flex-none lg:-mb-[70px]"
        >
          {transition && (
            <div
              key={`outgoing-${transition.id}`}
              aria-hidden="true"
              data-testid="vocab-writing-a-outgoing"
              className={`${
                transition.direction === "backward" ? "dh-write-outgoing-back" : "dh-write-outgoing"
              } dh-write-animating pointer-events-none absolute inset-x-0 top-0 flex h-full w-full items-center justify-center px-2 lg:h-[390px]`}
            >
              <div
                dir="ltr"
                className={`w-full max-w-[850px] select-none whitespace-pre-wrap break-words [overflow-wrap:anywhere] text-center ${writeTextClassName}`}
              >
                <span className="text-[#2fd37a]">
                  {transition.outgoingCompleted
                    ? transition.outgoingText
                    : transition.outgoingText.slice(0, transition.outgoingMatchedLen)}
                </span>
                {!transition.outgoingCompleted && transition.outgoingWrongTail.length > 0 && (
                  <span className="rounded-sm bg-[#ff5d5d]/15 text-[#ff5d5d] underline decoration-[#ff5d5d] decoration-2 underline-offset-4">
                    {transition.outgoingWrongTail}
                  </span>
                )}
                {!transition.outgoingCompleted && (
                  <span className="text-[#5b5255]">
                    {transition.outgoingText.slice(transition.outgoingMatchedLen)}
                  </span>
                )}
              </div>
            </div>
          )}

          <div
            ref={activePhraseRef}
            key={typistKey}
            data-testid="vocab-writing-a-active"
            className={`relative flex h-full w-full items-center justify-center px-2 lg:h-[390px] ${
              isTransitioning
                ? `${
                    transition?.direction === "backward"
                      ? "dh-write-incoming-back"
                      : "dh-write-incoming"
                  } dh-write-animating`
                : ""
            }`.trim()}
          >
            <div className="w-full max-w-[850px]">
              <InlineTextTypist
                targetText={current.text}
                initialBuffer={initialBufferForActive}
                active={!sessionPaused}
                align="center"
                dir="ltr"
                stableLayout={true}
                selectedWordIndices={selectedWordIndices}
                pendingClassName="text-[#5b5255]"
                textClassName={writeTextClassName}
                ariaLabel={
                  isAr
                    ? `اكتب الجملة ${safeIdx + 1} من ${sentences.length}`
                    : `Type sentence ${safeIdx + 1} of ${sentences.length}`
                }
                resetKey={typistKey}
                metricsBus={metricsBus}
                hideCaretWhenComplete={true}
                manualAdvanceOnEnter={true}
                showTouchHint={false}
                {...(onTypingStateChange ? { onDirtyChange: onTypingStateChange } : {})}
                onComplete={() => {
                  phraseBufferMapRef.current.set(safeIdx, current.text);
                  onCompleteSentence(current);
                }}
                onEnterWhenComplete={() => {
                  if (!sessionPaused) onAdvanceSentence();
                }}
              />
            </div>
          </div>
        </div>
      </div>

      {translationCard && translationCard.phraseIndex === safeIdx && (
        <div
          ref={arCardRef}
          data-testid="vocab-writing-a-translation-card"
          dir="rtl"
          className="dh-write-ar-card dh-ar fixed z-40 max-w-[min(90vw,420px)] rounded-[18px] border border-[#262224] bg-[#151315] px-4 py-2.5 text-center text-base font-medium leading-relaxed text-[#f4f1f0] shadow-lg"
          style={
            cardLayoutPos.positioned
              ? {
                  left: `${cardLayoutPos.leftPx}px`,
                  top: `${cardLayoutPos.topPx}px`,
                  fontFamily: "var(--dh-font-ar)",
                }
              : {
                  left: "50%",
                  top: "24%",
                  transform: "translateX(-50%)",
                  fontFamily: "var(--dh-font-ar)",
                }
          }
        >
          {translationCard.text}
        </div>
      )}
    </div>
  );
}
