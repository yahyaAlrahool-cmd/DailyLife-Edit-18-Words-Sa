import {
  useCallback,
  useEffect,
  useLayoutEffect,
  useMemo,
  useRef,
  useState,
  type CSSProperties,
  type KeyboardEvent as ReactKeyboardEvent,
  type MouseEvent as ReactMouseEvent,
  type PointerEvent as ReactPointerEvent,
  type ReactNode,
} from "react";
import { Check, RefreshCw } from "lucide-react";
import type { OxfordVocabularyEntry, WordStudyStatus } from "@/lib/simple/vocab-stage/schemas";
import type { UiLang } from "@/content/simple/ui-strings";
import { audioManager } from "@/lib/simple/audio/audio-manager";
import { scoreSpokenWordMatch } from "@/lib/simple/typing-matcher";
import { evaluateShadowingAttempt } from "@/lib/path/shadowing";
import { analyzeLowPronunciation } from "@/lib/simple/explain/typing-speech";
import {
  computeOutlineLayout,
  estimate22pxMediumWidth,
  STEP4_HORIZONTAL_PADDING_PX,
  STEP4_LINE_HEIGHT_PX,
  STEP4_PCT_UNDER_RESERVE_PX,
  type OutlineLayoutResult,
} from "@/lib/simple/step4-outline";
import { logActivity } from "@/lib/simple/activity/logger";
import { acquireSessionTimerMediaHold } from "@/lib/simple/session-timer";
import { SPEECH_SILENCE_MS, useSpeechRecognition } from "@/lib/simple/useSpeechRecognition";
import {
  REDUCED_MOTION_FADE_MS,
  resolveIsReducedMotion,
  useEffectiveReducedMotion,
} from "@/lib/simple/motion";
import { useSimpleStoreActions, useSimpleStoreSelector } from "@/lib/simple/store/useSimpleStore";
import { InlineTextTypist } from "@/components/simple/stage/InlineTextTypist";

const BASE_ROW_HEIGHT_PX = 46;
const DOUBLE_TAP_WINDOW_MS = 320;
const OUTLINE_FALLBACK_WIDTH_PX = 460;
const OUTLINE_FALLBACK_RIGHT_LIMIT_PX = 820;
const OUTLINE_FALLBACK_FREE_VERTICAL_PX = 460;
const OUTLINE_GROW_DURATION_MS = 280;
const OUTLINE_RETURN_DURATION_MS = 240;
const SWITCH_AND_EXIT_DURATION_MS = 220;

interface TrackedOutlineLayout extends OutlineLayoutResult {
  sourceTranscript: string;
}

function isSameOutlineLayout(a: TrackedOutlineLayout, b: TrackedOutlineLayout): boolean {
  return (
    a.sourceTranscript === b.sourceTranscript &&
    a.widthPx === b.widthPx &&
    a.heightPx === b.heightPx &&
    a.lineCount === b.lineCount &&
    a.maxLines === b.maxLines &&
    a.extraHeightPx === b.extraHeightPx &&
    a.radiusPx === b.radiusPx &&
    a.pctPosition === b.pctPosition &&
    a.pctUnderReservePx === b.pctUnderReservePx &&
    a.displacementBelowPx === b.displacementBelowPx &&
    a.visibleTranscript === b.visibleTranscript &&
    a.truncated === b.truncated
  );
}

type PracticeTarget = { kind: "word" } | { kind: "sentence"; index: number };
type MicPhase = "idle" | "choosing" | "selected" | "switching" | "exiting";
type HaloAnimState = "off" | "enter" | "steady" | "leave";

function hasRecognizedSpeechWord(rawText: string): boolean {
  return rawText
    .trim()
    .split(/\s+/)
    .some((tok) => /[\p{L}\p{N}]/u.test(tok));
}

function isTargetSame(a: PracticeTarget | null, b: PracticeTarget | null): boolean {
  if (!a || !b) return false;
  if (a.kind !== b.kind) return false;
  if (a.kind === "word" && b.kind === "word") return true;
  return a.kind === "sentence" && b.kind === "sentence" && a.index === b.index;
}

function buildRoundedOutlinePath(width: number, height: number): { d: string; length: number } {
  const strokeWidth = 2;
  const p = strokeWidth / 2;
  const innerW = Math.max(40, width - strokeWidth);
  const innerH = Math.max(30, height - strokeWidth);
  const r = Math.min(24, innerH / 2);
  const straightH = Math.max(0, innerH - 2 * r);
  const straightW = Math.max(0, innerW - 2 * r);
  const midY = p + innerH / 2;

  const d = [
    `M ${p} ${midY}`,
    straightH > 0 ? `L ${p} ${p + r}` : "",
    `A ${r} ${r} 0 0 1 ${p + r} ${p}`,
    `L ${p + innerW - r} ${p}`,
    `A ${r} ${r} 0 0 1 ${p + innerW} ${p + r}`,
    straightH > 0 ? `L ${p + innerW} ${p + innerH - r}` : "",
    `A ${r} ${r} 0 0 1 ${p + innerW - r} ${p + innerH}`,
    `L ${p + r} ${p + innerH}`,
    `A ${r} ${r} 0 0 1 ${p} ${p + innerH - r}`,
    "Z",
  ]
    .filter(Boolean)
    .join(" ");

  const length = Math.round(2 * straightW + 2 * straightH + 2 * Math.PI * r);
  return { d, length };
}

function escapeRegExp(str: string): string {
  return str.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
}

function renderHighlightedAcceptedForms(
  sentence: string,
  acceptedForms: readonly string[],
): ReactNode {
  const sorted = [...acceptedForms]
    .map((f) => f.trim())
    .filter(Boolean)
    .sort((a, b) => b.length - a.length);
  if (sorted.length === 0) return <span>{sentence}</span>;
  const pattern = new RegExp(`\\b(${sorted.map(escapeRegExp).join("|")})\\b`, "gi");
  const parts: ReactNode[] = [];
  let lastIndex = 0;
  let match: RegExpExecArray | null;
  let key = 0;

  while ((match = pattern.exec(sentence)) !== null) {
    if (match.index > lastIndex) {
      parts.push(<span key={key++}>{sentence.slice(lastIndex, match.index)}</span>);
    }
    parts.push(
      <span key={key++} className="font-semibold text-[#2fd37a]">
        {match[0]}
      </span>,
    );
    lastIndex = match.index + match[0].length;
  }

  if (lastIndex < sentence.length) {
    parts.push(<span key={key++}>{sentence.slice(lastIndex)}</span>);
  }
  return <span>{parts.length > 0 ? parts : sentence}</span>;
}

function scoreSpokenVocabTarget(
  acceptedForms: readonly string[],
  expectedSentence: string,
  transcript: string,
  kind: "word" | "sentence",
): number {
  if (kind === "word") {
    const scores = acceptedForms.map((form) => scoreSpokenWordMatch(form, transcript));
    return scores.length > 0 ? Math.max(...scores) : 0;
  }
  return evaluateShadowingAttempt({
    targetSentence: expectedSentence,
    spokenTranscript: transcript,
    attemptNumber: 1,
  }).similarityPct;
}

interface VocabStepWordsProps {
  entries: readonly OxfordVocabularyEntry[];
  currentWordIdx: number;
  studyById: Record<string, WordStudyStatus>;
  lang: UiLang;
  audioSpeed: number;
  showArabic?: boolean;
  sessionPaused?: boolean;
  onTypingStateChange?: (typing: boolean) => void;
  onUpdateStudy: (entryId: string, patch: Partial<WordStudyStatus>) => void;
  onAdvanceWord?: () => void;
}

export function VocabStepWords({
  entries,
  currentWordIdx,
  studyById,
  lang,
  audioSpeed,
  showArabic = true,
  sessionPaused = false,
  onTypingStateChange,
  onUpdateStudy,
  onAdvanceWord,
}: VocabStepWordsProps) {
  const safeIdx = Math.max(0, Math.min(entries.length - 1, currentWordIdx));
  const entry = entries[safeIdx] ?? entries[0]!;
  const study = studyById[entry.id] ?? {
    listened: false,
    spokenChecked: false,
    typedCompleted: false,
    completed: false,
  };

  return (
    <VocabWordPracticeView
      key={entry.id}
      entry={entry}
      index={safeIdx}
      total={entries.length}
      initialTypedCompleted={study.typedCompleted}
      lang={lang}
      audioSpeed={audioSpeed}
      showArabic={showArabic}
      sessionPaused={sessionPaused}
      onTypingStateChange={onTypingStateChange}
      onUpdateStudy={onUpdateStudy}
      onNextWord={onAdvanceWord}
    />
  );
}

function VocabWordPracticeView({
  entry,
  index,
  total,
  initialTypedCompleted,
  lang,
  audioSpeed,
  showArabic,
  sessionPaused,
  onTypingStateChange,
  onUpdateStudy,
  onNextWord,
}: {
  entry: OxfordVocabularyEntry;
  index: number;
  total: number;
  initialTypedCompleted: boolean;
  lang: UiLang;
  audioSpeed: number;
  showArabic: boolean;
  sessionPaused: boolean;
  onTypingStateChange?: ((typing: boolean) => void) | undefined;
  onUpdateStudy: (entryId: string, patch: Partial<WordStudyStatus>) => void;
  onNextWord?: (() => void) | undefined;
}) {
  const isAr = lang === "ar";
  const primaryTypeTarget = entry.acceptedForms[0] ?? entry.word;
  const examples = useMemo(() => entry.examples.slice(0, 3), [entry.examples]);
  const collocations = useMemo(() => entry.collocations.slice(0, 3), [entry.collocations]);

  const [micPhase, setMicPhase] = useState<MicPhase>("idle");
  const [selectedTarget, setSelectedTarget] = useState<PracticeTarget | null>(null);
  const [wordHaloAnim, setWordHaloAnim] = useState<HaloAnimState>("off");
  const [sentenceHaloAnims, setSentenceHaloAnims] = useState<Record<number, HaloAnimState>>({});
  const [selectionNonce, setSelectionNonce] = useState(0);
  const [capturedTranscript, setCapturedTranscript] = useState("");
  const [matchPct, setMatchPct] = useState<number | null>(null);
  const [typeMatched, setTypeMatched] = useState(initialTypedCompleted);
  const [showWordArabic, setShowWordArabic] = useState(false);
  const [swappedSentences, setSwappedSentences] = useState<Record<number, boolean>>({});
  const [wordExitFadeActive, setWordExitFadeActive] = useState(false);
  const [slotHeight, setSlotHeight] = useState(BASE_ROW_HEIGHT_PX);
  const [domReducedMotion, setDomReducedMotion] = useState(false);

  const columnRef = useRef<HTMLDivElement | null>(null);
  const sayItRef = useRef<HTMLButtonElement | null>(null);
  const wordRef = useRef<HTMLDivElement | null>(null);
  const sentencesZoneRef = useRef<HTMLDivElement | null>(null);
  const sentenceRefs = useRef<Array<HTMLButtonElement | null>>([]);
  const outlineRef = useRef<HTMLDivElement | null>(null);
  const bottomRowRef = useRef<HTMLDivElement | null>(null);
  const textMeasureSpanRef = useRef<HTMLSpanElement | null>(null);
  const measureCanvasCtxRef = useRef<CanvasRenderingContext2D | null | undefined>(undefined);
  const measureRafRef = useRef<number | null>(null);
  const silenceTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const transitionTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const mountedRef = useRef(true);

  const monotonicWidthRef = useRef(0);
  const monotonicLinesRef = useRef(1);
  const appliedDisplacementRef = useRef(0);
  const staticMetricsRef = useRef({
    initialWidthPx: OUTLINE_FALLBACK_WIDTH_PX,
    maxWidthPx: OUTLINE_FALLBACK_RIGHT_LIMIT_PX + 14,
    baseRowHeightPx: BASE_ROW_HEIGHT_PX,
    rightEdgeLimitPx: OUTLINE_FALLBACK_RIGHT_LIMIT_PX,
    freeVerticalSpacePx: OUTLINE_FALLBACK_FREE_VERTICAL_PX,
  });

  // Double-tap tracking for touch devices
  const lastTouchTapRef = useRef<{ key: string; time: number } | null>(null);
  const touchDblHandledAtRef = useRef<{ key: string; time: number } | null>(null);

  const { recordMistake } = useSimpleStoreActions();
  const motionSetting = useSimpleStoreSelector((s) => s.settings.motion);
  const hookReducedMotion = useEffectiveReducedMotion(motionSetting, columnRef);
  const isReducedMotion = hookReducedMotion || domReducedMotion;

  const speech = useSpeechRecognition({
    continuous: true,
    interimResults: true,
    lang: "en-US",
    paused: sessionPaused,
  });

  const micInteractive =
    micPhase === "choosing" || micPhase === "selected" || micPhase === "switching";
  const micActive = micPhase !== "idle";

  const isReducedMotionActive = useCallback((): boolean => {
    return resolveIsReducedMotion({
      motion: motionSetting,
      element: columnRef.current,
    });
  }, [motionSetting]);

  useLayoutEffect(() => {
    setDomReducedMotion(isReducedMotionActive());
  }, [isReducedMotionActive]);

  const clearSilenceTimer = useCallback(() => {
    if (silenceTimerRef.current !== null) {
      clearTimeout(silenceTimerRef.current);
      silenceTimerRef.current = null;
    }
  }, []);

  const clearTransitionTimer = useCallback(() => {
    if (transitionTimerRef.current !== null) {
      clearTimeout(transitionTimerRef.current);
      transitionTimerRef.current = null;
    }
  }, []);

  const cancelMeasureRaf = useCallback(() => {
    if (measureRafRef.current !== null && typeof cancelAnimationFrame === "function") {
      cancelAnimationFrame(measureRafRef.current);
      measureRafRef.current = null;
    }
  }, []);

  const createInitialOutlineLayout = useCallback(
    (
      initialW = OUTLINE_FALLBACK_WIDTH_PX,
      maxW = OUTLINE_FALLBACK_RIGHT_LIMIT_PX + 14,
      baseRowH = BASE_ROW_HEIGHT_PX,
      rightLimit = OUTLINE_FALLBACK_RIGHT_LIMIT_PX,
      freeVertical = OUTLINE_FALLBACK_FREE_VERTICAL_PX,
    ): TrackedOutlineLayout => {
      const base = computeOutlineLayout({
        transcript: "",
        initialWidthPx: initialW,
        maxWidthPx: maxW,
        baseRowHeightPx: baseRowH,
        lineHeightPx: STEP4_LINE_HEIGHT_PX,
        horizontalPaddingPx: STEP4_HORIZONTAL_PADDING_PX,
        freeVerticalSpacePx: freeVertical,
        prevWidthPx: 0,
        prevLines: 1,
        rightEdgeLimitPx: rightLimit,
        pctUnderReservePx: STEP4_PCT_UNDER_RESERVE_PX,
        measureTextWidth: estimate22pxMediumWidth,
      });
      return { ...base, sourceTranscript: "" };
    },
    [],
  );

  const [outlineLayout, setOutlineLayout] = useState<TrackedOutlineLayout>(() =>
    createInitialOutlineLayout(),
  );

  const resetElasticOutline = useCallback(() => {
    monotonicWidthRef.current = 0;
    monotonicLinesRef.current = 1;
    appliedDisplacementRef.current = 0;
    const m = staticMetricsRef.current;
    const next = computeOutlineLayout({
      transcript: "",
      initialWidthPx: m.initialWidthPx,
      maxWidthPx: m.maxWidthPx,
      baseRowHeightPx: m.baseRowHeightPx,
      lineHeightPx: STEP4_LINE_HEIGHT_PX,
      horizontalPaddingPx: STEP4_HORIZONTAL_PADDING_PX,
      freeVerticalSpacePx: m.freeVerticalSpacePx,
      prevWidthPx: 0,
      prevLines: 1,
      rightEdgeLimitPx: m.rightEdgeLimitPx,
      pctUnderReservePx: STEP4_PCT_UNDER_RESERVE_PX,
      measureTextWidth: estimate22pxMediumWidth,
    });
    const tracked: TrackedOutlineLayout = { ...next, sourceTranscript: "" };
    setOutlineLayout((prev) => (isSameOutlineLayout(prev, tracked) ? prev : tracked));
  }, []);

  // Mic mode counts as active session time so waiting in mic mode never triggers idle pause
  useEffect(() => {
    if (!micActive) return;
    return acquireSessionTimerMediaHold();
  }, [micActive]);

  useEffect(() => {
    mountedRef.current = true;
    onTypingStateChange?.(false);
    return () => {
      mountedRef.current = false;
      cancelMeasureRaf();
      clearSilenceTimer();
      clearTransitionTimer();
      speech.stop();
      audioManager.stop();
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [cancelMeasureRaf, clearSilenceTimer, clearTransitionTimer]);

  // Stop speech when session pauses
  useEffect(() => {
    if (sessionPaused) {
      speech.stop();
      audioManager.stop();
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [sessionPaused]);

  // If AR is turned off in header, reset any active Arabic reveal
  useEffect(() => {
    if (!showArabic) {
      setShowWordArabic(false);
      setSwappedSentences({});
    }
  }, [showArabic]);

  // Single rAF measure -> compute -> write loop matching StageStep4PracticeWords
  const runOutlineMeasureFrame = useCallback(() => {
    if (!mountedRef.current) return;
    const zoneEl = sentencesZoneRef.current;
    if (!zoneEl) return;

    const zRect = zoneEl.getBoundingClientRect();
    const zW = Math.round(zRect.width);
    const sayItRect = sayItRef.current?.getBoundingClientRect();
    const columnRect = columnRef.current?.getBoundingClientRect();
    const bottomRowRect = bottomRowRef.current?.getBoundingClientRect();
    const footerEl = columnRef.current?.closest(".dh-stage-root")?.querySelector("footer");
    const footerRect = footerEl ? footerEl.getBoundingClientRect() : null;

    let maxW = 0;
    let maxH = BASE_ROW_HEIGHT_PX;
    for (let i = 0; i < examples.length; i++) {
      const btn = sentenceRefs.current[i];
      if (!btn) continue;
      const rect = btn.getBoundingClientRect();
      if (rect.width > maxW) maxW = Math.ceil(rect.width);
      if (rect.height + 6 > maxH) maxH = Math.ceil(rect.height) + 6;
    }
    const nextSlotHeight = Math.max(BASE_ROW_HEIGHT_PX, maxH);

    const hasRealWidth = zW > 0;
    const rightEdgeLimitPx = hasRealWidth
      ? sayItRect && sayItRect.width > 0
        ? Math.max(zW, Math.round(sayItRect.right - zRect.left))
        : zW
      : OUTLINE_FALLBACK_RIGHT_LIMIT_PX;
    const maxOutlineWidthPx = rightEdgeLimitPx + 14;
    const initialOutlineWidthPx = hasRealWidth
      ? Math.min(
          maxOutlineWidthPx,
          Math.max(220, maxW > 0 ? maxW + STEP4_HORIZONTAL_PADDING_PX : OUTLINE_FALLBACK_WIDTH_PX),
        )
      : OUTLINE_FALLBACK_WIDTH_PX;

    let freeVerticalSpacePx = OUTLINE_FALLBACK_FREE_VERTICAL_PX;
    if (columnRect && columnRect.height > 0 && bottomRowRect && bottomRowRect.height > 0) {
      const bottomCeiling = footerRect
        ? Math.min(columnRect.bottom, footerRect.top - 8)
        : columnRect.bottom - 8;
      const restingBottomRowBottom = bottomRowRect.bottom - appliedDisplacementRef.current;
      freeVerticalSpacePx = Math.max(0, Math.floor(bottomCeiling - restingBottomRowBottom));
    }

    staticMetricsRef.current = {
      initialWidthPx: initialOutlineWidthPx,
      maxWidthPx: maxOutlineWidthPx,
      baseRowHeightPx: nextSlotHeight,
      rightEdgeLimitPx,
      freeVerticalSpacePx,
    };

    const spanWidthPx = textMeasureSpanRef.current
      ? Math.ceil(textMeasureSpanRef.current.getBoundingClientRect().width)
      : 0;

    if (measureCanvasCtxRef.current === undefined && typeof document !== "undefined") {
      const isJsdom = typeof navigator !== "undefined" && /jsdom/i.test(navigator.userAgent);
      if (isJsdom) {
        measureCanvasCtxRef.current = null;
      } else {
        try {
          const canvas = document.createElement("canvas");
          const ctx = canvas.getContext("2d");
          if (ctx) {
            const sampleEl = textMeasureSpanRef.current ?? zoneEl;
            const computed =
              typeof window !== "undefined" && typeof window.getComputedStyle === "function"
                ? window.getComputedStyle(sampleEl)
                : null;
            const fontFamily = computed?.fontFamily || "Inter, system-ui, sans-serif";
            ctx.font = `500 22px ${fontFamily}`;
          }
          measureCanvasCtxRef.current = ctx ?? null;
        } catch {
          measureCanvasCtxRef.current = null;
        }
      }
    }

    const canvasCtx = measureCanvasCtxRef.current;
    const normalizedTranscript = capturedTranscript.replace(/\s+/g, " ").trim();
    const rawCanvasFullW =
      canvasCtx && normalizedTranscript ? canvasCtx.measureText(normalizedTranscript).width : 0;
    const spanToCanvasScale =
      spanWidthPx > 0 && rawCanvasFullW > 0 ? spanWidthPx / rawCanvasFullW : 1;
    const estFullW = normalizedTranscript ? estimate22pxMediumWidth(normalizedTranscript) : 0;
    const spanToEstScale = spanWidthPx > 0 && estFullW > 0 ? spanWidthPx / estFullW : 1;

    const measureTextWidth = (sample: string): number => {
      if (!sample) return 0;
      if (canvasCtx && rawCanvasFullW > 0) {
        const cw = canvasCtx.measureText(sample).width;
        if (cw > 0) return Math.ceil(cw * spanToCanvasScale);
      }
      if (spanWidthPx > 0 && normalizedTranscript) {
        if (sample === normalizedTranscript) return spanWidthPx;
        return Math.ceil(estimate22pxMediumWidth(sample) * spanToEstScale);
      }
      return estimate22pxMediumWidth(sample);
    };

    const computed = computeOutlineLayout({
      transcript: capturedTranscript,
      initialWidthPx: initialOutlineWidthPx,
      maxWidthPx: maxOutlineWidthPx,
      baseRowHeightPx: nextSlotHeight,
      lineHeightPx: STEP4_LINE_HEIGHT_PX,
      horizontalPaddingPx: STEP4_HORIZONTAL_PADDING_PX,
      freeVerticalSpacePx,
      prevWidthPx: capturedTranscript.trim() ? monotonicWidthRef.current : 0,
      prevLines: capturedTranscript.trim() ? monotonicLinesRef.current : 1,
      rightEdgeLimitPx,
      pctUnderReservePx: STEP4_PCT_UNDER_RESERVE_PX,
      measureTextWidth,
    });

    const nextTracked: TrackedOutlineLayout = {
      ...computed,
      sourceTranscript: capturedTranscript,
    };

    monotonicWidthRef.current = nextTracked.widthPx;
    monotonicLinesRef.current = nextTracked.lineCount;
    appliedDisplacementRef.current = nextTracked.displacementBelowPx;

    setSlotHeight((prev) => (prev === nextSlotHeight ? prev : nextSlotHeight));
    setOutlineLayout((prev) => (isSameOutlineLayout(prev, nextTracked) ? prev : nextTracked));
  }, [capturedTranscript, examples.length]);

  const scheduleMeasureFrame = useCallback(() => {
    if (typeof requestAnimationFrame !== "function") {
      runOutlineMeasureFrame();
      return;
    }
    cancelMeasureRaf();
    measureRafRef.current = requestAnimationFrame(() => {
      measureRafRef.current = null;
      runOutlineMeasureFrame();
    });
  }, [cancelMeasureRaf, runOutlineMeasureFrame]);

  useLayoutEffect(() => {
    runOutlineMeasureFrame();
    if (typeof ResizeObserver === "undefined") return;
    const ro = new ResizeObserver(() => {
      scheduleMeasureFrame();
    });
    if (columnRef.current) ro.observe(columnRef.current);
    if (sentencesZoneRef.current) ro.observe(sentencesZoneRef.current);
    for (const el of sentenceRefs.current) {
      if (el) ro.observe(el);
    }
    return () => ro.disconnect();
  }, [runOutlineMeasureFrame, scheduleMeasureFrame, swappedSentences, entry.id, examples]);

  useEffect(() => {
    scheduleMeasureFrame();
  }, [capturedTranscript, micPhase, matchPct, scheduleMeasureFrame]);

  const exitMicMode = useCallback(() => {
    clearSilenceTimer();
    clearTransitionTimer();
    speech.stop();
    speech.setTranscript("");

    if (micPhase === "idle" || micPhase === "exiting") return;

    setMicPhase("exiting");
    setWordExitFadeActive(true);
    setWordHaloAnim((prev) => (prev === "enter" || prev === "steady" ? "leave" : "off"));
    setSentenceHaloAnims((prev) => {
      const next: Record<number, HaloAnimState> = {};
      for (const key of Object.keys(prev)) {
        const idx = Number(key);
        const cur = prev[idx];
        next[idx] = cur === "enter" || cur === "steady" ? "leave" : "off";
      }
      return next;
    });

    setCapturedTranscript("");
    setMatchPct(null);
    resetElasticOutline();

    const delayMs = isReducedMotionActive() ? REDUCED_MOTION_FADE_MS : SWITCH_AND_EXIT_DURATION_MS;
    transitionTimerRef.current = setTimeout(() => {
      transitionTimerRef.current = null;
      if (!mountedRef.current) return;
      setMicPhase("idle");
      setSelectedTarget(null);
      setWordHaloAnim("off");
      setSentenceHaloAnims({});
      setCapturedTranscript("");
      setMatchPct(null);
      setWordExitFadeActive(false);
    }, delayMs);
  }, [
    clearSilenceTimer,
    clearTransitionTimer,
    speech,
    micPhase,
    resetElasticOutline,
    isReducedMotionActive,
  ]);

  // Global outside-press handler ONLY while mic mode is interactive
  useEffect(() => {
    if (!micInteractive || typeof document === "undefined") return;

    const isInsideProtected = (target: EventTarget | null): boolean => {
      if (!(target instanceof Node)) return false;
      if (sayItRef.current?.contains(target)) return true;
      if (wordRef.current?.contains(target)) return true;
      if (sentenceRefs.current.some((el) => el?.contains(target))) return true;
      if (outlineRef.current?.contains(target)) return true;
      return false;
    };

    const handleOutside = (ev: Event) => {
      if (isInsideProtected(ev.target)) return;
      exitMicMode();
    };

    document.addEventListener("pointerdown", handleOutside, true);
    document.addEventListener("click", handleOutside, true);
    return () => {
      document.removeEventListener("pointerdown", handleOutside, true);
      document.removeEventListener("click", handleOutside, true);
    };
  }, [micInteractive, exitMicMode]);

  const finalizeSpokenAttempt = useCallback(
    (spokenText: string, target: PracticeTarget) => {
      const expectedText =
        target.kind === "word" ? primaryTypeTarget : (examples[target.index]?.en ?? entry.word);
      const score = scoreSpokenVocabTarget(
        entry.acceptedForms,
        expectedText,
        spokenText,
        target.kind,
      );
      setCapturedTranscript(spokenText);
      setMatchPct(score);
      speech.stop();

      logActivity({
        type: "pronunciation_score",
        area: "vocabulary",
        stageId: `vocab-${entry.cefr.toLowerCase()}`,
        step: 1,
        word: entry.word.toLowerCase(),
        scorePct: score,
      });
      logActivity({
        type: "word_practiced",
        area: "vocabulary",
        stageId: `vocab-${entry.cefr.toLowerCase()}`,
        step: 1,
        word: entry.word.toLowerCase(),
      });
      onUpdateStudy(entry.id, {
        spokenChecked: true,
        spokenTranscript: spokenText,
        completed: true,
      });

      const lowPron = analyzeLowPronunciation({
        expectedText,
        transcript: spokenText,
        scorePct: score,
      });
      if (lowPron.isLowScore) {
        const heard = spokenText.trim() || "(unclear)";
        void recordMistake({
          kind: "pronunciation",
          prompt: `Pronounce "${expectedText}" aloud`,
          userAnswer: heard,
          correctAnswer: expectedText,
          whyWrong: `Unrecognised sound for "${expectedText}" (match ${score}%).`,
          whyRight: "Listen to the audio and stress the syllables clearly.",
          why: `Unrecognised word "${expectedText}" in "${heard}" (match ${score}%).`,
          tip: "Listen first and repeat slowly.",
          ruleId: null,
          wordId: entry.id,
          word: entry.word.toLowerCase(),
          stageId: `vocab-${entry.cefr.toLowerCase()}`,
          sourceLabel: `Words · ${entry.cefr} · ${entry.word}`,
          itemSnapshot: {
            exerciseType: "pronunciation",
            prompt: `Say "${expectedText}" aloud`,
            options: [],
            correctAnswer: expectedText,
            audioText: expectedText,
            word: entry.word.toLowerCase(),
          },
        });
      }
    },
    [entry, examples, onUpdateStudy, primaryTypeTarget, recordMistake, speech],
  );

  const selectedTargetKey =
    selectedTarget === null
      ? "none"
      : selectedTarget.kind === "word"
        ? "word"
        : `sentence-${selectedTarget.index}`;

  // Stream live transcript & restart 1000ms silence timer on interim/final results
  useEffect(() => {
    if (micPhase !== "selected" || selectedTarget === null || matchPct !== null || sessionPaused) {
      clearSilenceTimer();
      return;
    }

    if (!hasRecognizedSpeechWord(speech.displayTranscript)) {
      clearSilenceTimer();
      return;
    }

    setCapturedTranscript(speech.displayTranscript);
    clearSilenceTimer();

    const activeTarget = selectedTarget;
    const snapshotText = speech.displayTranscript;
    silenceTimerRef.current = setTimeout(() => {
      silenceTimerRef.current = null;
      finalizeSpokenAttempt(snapshotText, activeTarget);
    }, SPEECH_SILENCE_MS);

    return () => {
      clearSilenceTimer();
    };
  }, [
    micPhase,
    selectedTarget,
    selectedTargetKey,
    matchPct,
    sessionPaused,
    speech.displayTranscript,
    speech.resultTick,
    clearSilenceTimer,
    finalizeSpokenAttempt,
  ]);

  const handleSayItClick = () => {
    if (sessionPaused) return;
    audioManager.stop();
    if (micPhase === "idle" || micPhase === "exiting") {
      clearTransitionTimer();
      clearSilenceTimer();
      setMicPhase("choosing");
      setWordExitFadeActive(false);
      setSelectedTarget(null);
      setWordHaloAnim("enter");
      const initialSentenceHalos: Record<number, HaloAnimState> = {};
      for (let i = 0; i < examples.length; i++) {
        initialSentenceHalos[i] = "enter";
      }
      setSentenceHaloAnims(initialSentenceHalos);
      setCapturedTranscript("");
      setMatchPct(null);
      resetElasticOutline();
      speech.setTranscript("");
      void speech.start({ continuous: true });
      return;
    }

    clearSilenceTimer();
    setCapturedTranscript("");
    setMatchPct(null);
    resetElasticOutline();
    speech.setTranscript("");
    if (speech.listening) {
      speech.stop();
    }
    void speech.start({ continuous: true });
  };

  const applySelectionToTarget = useCallback(
    (target: PracticeTarget, fromPhase: "choosing" | "switching") => {
      setSelectedTarget(target);
      setMicPhase("selected");
      setSelectionNonce((n) => n + 1);
      setCapturedTranscript("");
      setMatchPct(null);
      resetElasticOutline();
      speech.setTranscript("");
      setWordHaloAnim(
        target.kind === "word"
          ? fromPhase === "choosing"
            ? "steady"
            : "enter"
          : fromPhase === "choosing"
            ? "leave"
            : "off",
      );
      setSentenceHaloAnims(() => {
        const next: Record<number, HaloAnimState> = {};
        for (let i = 0; i < examples.length; i++) {
          const hit = target.kind === "sentence" && target.index === i;
          next[i] = hit
            ? fromPhase === "choosing"
              ? "steady"
              : "enter"
            : fromPhase === "choosing"
              ? "leave"
              : "off";
        }
        return next;
      });
      if (!speech.listening) {
        void speech.start({ continuous: true });
      }
    },
    [examples.length, resetElasticOutline, speech],
  );

  const handleSelectTarget = (target: PracticeTarget) => {
    clearSilenceTimer();
    if (micPhase === "choosing") {
      applySelectionToTarget(target, "choosing");
      return;
    }
    if (micPhase === "selected" && isTargetSame(selectedTarget, target)) {
      return;
    }

    clearTransitionTimer();
    setMicPhase("switching");
    setCapturedTranscript("");
    setMatchPct(null);
    resetElasticOutline();
    setWordHaloAnim((prev) => (prev === "enter" || prev === "steady" ? "leave" : "off"));
    setSentenceHaloAnims((prev) => {
      const next: Record<number, HaloAnimState> = {};
      for (const key of Object.keys(prev)) {
        const idx = Number(key);
        const cur = prev[idx];
        next[idx] = cur === "enter" || cur === "steady" ? "leave" : "off";
      }
      return next;
    });

    const delayMs = isReducedMotionActive() ? REDUCED_MOTION_FADE_MS : SWITCH_AND_EXIT_DURATION_MS;
    transitionTimerRef.current = setTimeout(() => {
      transitionTimerRef.current = null;
      if (!mountedRef.current) return;
      applySelectionToTarget(target, "switching");
    }, delayMs);
  };

  const toggleWordArabic = () => {
    if (!showArabic || !entry.arabicTranslation) return;
    audioManager.stop();
    setShowWordArabic((prev) => !prev);
  };

  const toggleSentenceArabic = (idx: number) => {
    const ex = examples[idx];
    if (!ex || !showArabic || !ex.ar) return;
    audioManager.stop();
    setSwappedSentences((prev) => ({ ...prev, [idx]: !prev[idx] }));
  };

  const handleWordClick = (ev: ReactMouseEvent<HTMLDivElement>) => {
    if (micInteractive) {
      handleSelectTarget({ kind: "word" });
      return;
    }
    if (ev.detail >= 2 || sessionPaused) return;
    audioManager.speakText(entry.word, audioSpeed);
    onUpdateStudy(entry.id, { listened: true });
  };

  const handleWordDoubleClick = () => {
    if (micInteractive) return;
    const touchRecent = touchDblHandledAtRef.current;
    if (touchRecent && touchRecent.key === "word" && Date.now() - touchRecent.time < 350) {
      touchDblHandledAtRef.current = null;
      return;
    }
    toggleWordArabic();
  };

  const handleWordPointerUp = (ev: ReactPointerEvent<HTMLDivElement>) => {
    if (micInteractive || ev.pointerType !== "touch") return;
    const now = Date.now();
    const prev = lastTouchTapRef.current;
    if (prev && prev.key === "word" && now - prev.time <= DOUBLE_TAP_WINDOW_MS) {
      lastTouchTapRef.current = null;
      touchDblHandledAtRef.current = { key: "word", time: now };
      toggleWordArabic();
    } else {
      lastTouchTapRef.current = { key: "word", time: now };
    }
  };

  const handleWordKeyDown = (ev: ReactKeyboardEvent<HTMLDivElement>) => {
    if (ev.key !== "Enter" && ev.key !== " ") return;
    ev.preventDefault();
    ev.stopPropagation();
    if (micInteractive) {
      handleSelectTarget({ kind: "word" });
    } else if (ev.key === "Enter" && typeMatched) {
      onNextWord?.();
    } else if (!sessionPaused) {
      audioManager.speakText(entry.word, audioSpeed);
      onUpdateStudy(entry.id, { listened: true });
    }
  };

  const handleSentenceClick = (
    idx: number,
    text: string,
    ev: ReactMouseEvent<HTMLButtonElement>,
  ) => {
    if (micInteractive) {
      handleSelectTarget({ kind: "sentence", index: idx });
      return;
    }
    if (ev.detail >= 2 || sessionPaused) return;
    audioManager.speakText(text, audioSpeed);
    onUpdateStudy(entry.id, { listened: true });
  };

  const handleSentenceDoubleClick = (idx: number) => {
    if (micInteractive) return;
    const key = `s-${idx}`;
    const touchRecent = touchDblHandledAtRef.current;
    if (touchRecent && touchRecent.key === key && Date.now() - touchRecent.time < 350) {
      touchDblHandledAtRef.current = null;
      return;
    }
    toggleSentenceArabic(idx);
  };

  const handleSentencePointerUp = (idx: number, ev: ReactPointerEvent<HTMLButtonElement>) => {
    if (micInteractive || ev.pointerType !== "touch") return;
    const key = `s-${idx}`;
    const now = Date.now();
    const prev = lastTouchTapRef.current;
    if (prev && prev.key === key && now - prev.time <= DOUBLE_TAP_WINDOW_MS) {
      lastTouchTapRef.current = null;
      touchDblHandledAtRef.current = { key, time: now };
      toggleSentenceArabic(idx);
    } else {
      lastTouchTapRef.current = { key, time: now };
    }
  };

  const handleSentenceKeyDown = (
    idx: number,
    text: string,
    ev: ReactKeyboardEvent<HTMLButtonElement>,
  ) => {
    if (ev.key !== "Enter" && ev.key !== " ") return;
    ev.preventDefault();
    if (micInteractive) {
      handleSelectTarget({ kind: "sentence", index: idx });
    } else if (!sessionPaused) {
      audioManager.speakText(text, audioSpeed);
      onUpdateStudy(entry.id, { listened: true });
    }
  };

  const isRippling = micInteractive && speech.listening && matchPct === null;
  const wordHaloVisible =
    micInteractive &&
    (micPhase === "choosing" || (micPhase === "selected" && selectedTarget?.kind === "word"));

  const reservedRows = examples.length + 1;
  const zoneHeightPx = reservedRows * slotHeight;

  const showOutline =
    selectedTarget !== null &&
    (micPhase === "selected" || micPhase === "switching" || micPhase === "exiting");

  const outlineSlotIndex =
    selectedTarget !== null && micPhase === "selected"
      ? selectedTarget.kind === "word"
        ? 0
        : selectedTarget.index + 1
      : null;

  const outlineState: "drawing" | "retracting" | "exiting" =
    micPhase === "exiting" ? "exiting" : micPhase === "switching" ? "retracting" : "drawing";

  const extraDisplacementPx = showOutline ? outlineLayout.displacementBelowPx : 0;
  const rowsReturning = micPhase === "switching" || micPhase === "exiting" || !capturedTranscript;
  const outlineGeometryDurationMs = rowsReturning
    ? OUTLINE_RETURN_DURATION_MS
    : OUTLINE_GROW_DURATION_MS;

  const displayedTranscript =
    outlineLayout.sourceTranscript === capturedTranscript
      ? outlineLayout.visibleTranscript
      : capturedTranscript;

  const { d: outlinePath, length: outlineLength } = useMemo(
    () => buildRoundedOutlinePath(outlineLayout.widthPx, outlineLayout.heightPx),
    [outlineLayout.widthPx, outlineLayout.heightPx],
  );

  const showWordArabicItem = Boolean(showArabic && showWordArabic && entry.arabicTranslation);
  const visibleSpeechError =
    speech.errorMessage && speech.lastErrorCode !== "no-speech" ? speech.errorMessage : null;

  return (
    <div
      ref={columnRef}
      data-testid="vocab-words-column"
      className="relative flex h-full min-h-0 w-full flex-col justify-center overflow-visible px-6 py-6"
    >
      {/* Hidden offscreen measuring span matching outline transcript typography */}
      <span
        ref={textMeasureSpanRef}
        aria-hidden="true"
        data-testid="vocab-words-transcript-measurer"
        className="pointer-events-none invisible fixed left-0 top-0 whitespace-nowrap text-[22px] font-medium leading-[1.3]"
      >
        {capturedTranscript}
      </span>

      <div className="dh-fade-up flex min-h-0 w-full flex-col overflow-visible">
        {/* a) Meta line + big word row + Say it control */}
        <p className="text-sm font-semibold text-[#a8a2a3]">
          {entry.partOfSpeech} ·{" "}
          {isAr ? `الكلمة ${index + 1} من ${total}` : `word ${index + 1} of ${total}`}
        </p>

        <div className="mt-2 flex items-center justify-between gap-4">
          <div className="min-w-0 flex-1 overflow-visible">
            <div
              ref={wordRef}
              role="button"
              tabIndex={0}
              aria-label={
                micInteractive ? `Select word ${entry.word} to speak` : `Listen to ${entry.word}`
              }
              data-testid="vocab-words-big-word"
              data-halo={wordHaloVisible ? "visible" : "hidden"}
              data-halo-state={wordHaloAnim}
              data-selected={
                micPhase === "selected" && selectedTarget?.kind === "word" ? "true" : "false"
              }
              style={{ "--dh-halo-delay": "0ms" } as CSSProperties}
              onClick={handleWordClick}
              onDoubleClick={handleWordDoubleClick}
              onPointerUp={handleWordPointerUp}
              onKeyDown={handleWordKeyDown}
              className={`dh-target-halo dh-word-halo inline-flex max-w-full cursor-pointer items-center text-left focus-visible:outline-none ${
                wordExitFadeActive ? "dh-word-exit-fade" : ""
              }`}
            >
              <InlineTextTypist
                targetText={primaryTypeTarget}
                initialBuffer={initialTypedCompleted ? primaryTypeTarget : ""}
                resetKey={entry.id}
                active={!sessionPaused && !micInteractive}
                autoAdvanceDelayMs={0}
                align="left"
                showTouchHint={false}
                ariaLabel={`Type ${primaryTypeTarget}`}
                pendingClassName="text-[#5b5255]"
                overrideTextColorClassName={micInteractive ? "text-[#f2eeef]" : undefined}
                textClassName="max-w-full break-words [overflow-wrap:anywhere] text-[clamp(42px,8vw,120px)] font-extrabold leading-[1.03] tracking-tight"
                {...(onTypingStateChange ? { onDirtyChange: onTypingStateChange } : {})}
                onComplete={(stats) => {
                  setTypeMatched(true);
                  logActivity({
                    type: "word_practiced",
                    area: "vocabulary",
                    stageId: `vocab-${entry.cefr.toLowerCase()}`,
                    step: 1,
                    word: entry.word.toLowerCase(),
                  });
                  logActivity({
                    type: "item_answered",
                    area: "vocabulary",
                    stageId: `vocab-${entry.cefr.toLowerCase()}`,
                    step: 1,
                    correct: stats.errorCount === 0,
                    itemType: "typing",
                    skill: "words",
                    word: entry.word.toLowerCase(),
                  });
                  onUpdateStudy(entry.id, {
                    typedCompleted: true,
                    completed: true,
                  });
                }}
                {...(onNextWord ? { onEnterWhenComplete: onNextWord } : {})}
              />
            </div>
          </div>

          <button
            ref={sayItRef}
            type="button"
            disabled={sessionPaused}
            aria-label={isAr ? "انطق الكلمة" : "Say it"}
            aria-pressed={micInteractive}
            onClick={handleSayItClick}
            className="inline-flex shrink-0 cursor-pointer items-center gap-3 rounded-full focus-visible:outline-none disabled:cursor-not-allowed disabled:opacity-50"
          >
            <span className="relative flex size-[54px] shrink-0 items-center justify-center overflow-hidden rounded-full bg-[#15392a]">
              <span className="size-[42px] rounded-full bg-[#2fd37a]" />
              {isRippling && (
                <>
                  <span
                    aria-hidden="true"
                    data-testid="vocab-words-sayit-ripple"
                    className="dh-sayit-ripple"
                  />
                  <span aria-hidden="true" className="dh-sayit-ripple dh-sayit-ripple-2" />
                </>
              )}
            </span>
            <span className="text-[17px] font-bold leading-none text-[#f4f1f0]">
              {isAr ? "انطقها" : "Say it"}
            </span>
          </button>
        </div>

        {/* b) Example sentences zone with reserved (examples.length + 1) row height */}
        <div
          ref={sentencesZoneRef}
          data-testid="vocab-words-sentences-zone"
          style={{ height: `${zoneHeightPx}px` }}
          className="relative mt-5 w-full overflow-visible"
        >
          {examples.map((ex, i) => {
            const shiftedBelow = outlineSlotIndex !== null && i >= outlineSlotIndex;
            const visualSlot = shiftedBelow ? i + 1 : i;
            const translateYPx = visualSlot * slotHeight + (shiftedBelow ? extraDisplacementPx : 0);
            const sentenceHaloVisible =
              micInteractive &&
              (micPhase === "choosing" ||
                (micPhase === "selected" &&
                  selectedTarget?.kind === "sentence" &&
                  selectedTarget.index === i));
            const sentenceSelected =
              micPhase === "selected" &&
              selectedTarget?.kind === "sentence" &&
              selectedTarget.index === i;

            const showSwappedArabic = Boolean(showArabic && swappedSentences[i] && ex.ar);

            return (
              <div
                key={`${entry.id}-ex-${i}`}
                data-row-phase={rowsReturning ? "returning" : "sliding"}
                style={{
                  height: `${slotHeight}px`,
                  transform: `translate3d(0, ${translateYPx}px, 0)`,
                }}
                className="dh-step4-row absolute inset-x-0 top-0 flex items-center"
              >
                <button
                  ref={(el) => {
                    sentenceRefs.current[i] = el;
                  }}
                  type="button"
                  data-testid={`vocab-words-example-${i}`}
                  data-halo={sentenceHaloVisible ? "visible" : "hidden"}
                  data-halo-state={sentenceHaloAnims[i] ?? "off"}
                  data-selected={sentenceSelected ? "true" : "false"}
                  style={{ "--dh-halo-delay": `${(i + 1) * 40}ms` } as CSSProperties}
                  aria-label={
                    micInteractive
                      ? `Select sentence ${i + 1} to speak: ${ex.en}`
                      : `Listen to example sentence ${i + 1}: ${ex.en}`
                  }
                  onClick={(ev) => handleSentenceClick(i, ex.en, ev)}
                  onDoubleClick={() => handleSentenceDoubleClick(i)}
                  onPointerUp={(ev) => handleSentencePointerUp(i, ev)}
                  onKeyDown={(ev) => handleSentenceKeyDown(i, ex.en, ev)}
                  className="dh-target-halo dh-sentence-halo inline-flex max-w-full cursor-pointer items-center text-left text-[22px] font-medium leading-[1.3] text-[#f4f1f0] focus-visible:outline-none"
                >
                  {showSwappedArabic ? (
                    <span dir="rtl" lang="ar" className="dh-ar font-normal text-[#f4f1f0]">
                      {ex.ar}
                    </span>
                  ) : (
                    renderHighlightedAcceptedForms(ex.en, entry.acceptedForms)
                  )}
                </button>
              </div>
            );
          })}

          {/* c) Drawn speaking outline in the reserved row directly under the selected target */}
          {showOutline && (
            <div
              data-row-phase={rowsReturning ? "returning" : "sliding"}
              style={{
                minHeight: `${slotHeight}px`,
                transform: `translate3d(0, ${
                  (selectedTarget.kind === "word" ? 0 : selectedTarget.index + 1) * slotHeight
                }px, 0)`,
              }}
              className="dh-step4-row absolute inset-x-0 top-0 flex flex-col justify-start"
            >
              <div
                data-outline-state={outlineState}
                className="dh-outline-wrap flex w-full items-center gap-4"
              >
                <div
                  ref={outlineRef}
                  data-testid="vocab-words-speaking-outline"
                  data-outline-state={outlineState}
                  data-line-count={outlineLayout.lineCount}
                  aria-label="Speaking outline, ready to speak"
                  style={{
                    width: `${outlineLayout.widthPx}px`,
                    height: `${outlineLayout.heightPx}px`,
                    borderRadius: `${outlineLayout.radiusPx}px`,
                    contain: "layout paint",
                    transition: isReducedMotion
                      ? "none"
                      : `width ${outlineGeometryDurationMs}ms cubic-bezier(0.2, 0.8, 0.2, 1), height ${outlineGeometryDurationMs}ms cubic-bezier(0.2, 0.8, 0.2, 1), border-radius ${outlineGeometryDurationMs}ms cubic-bezier(0.2, 0.8, 0.2, 1)`,
                  }}
                  className="relative -ml-3.5 flex shrink-0 items-center px-3.5 sm:-ml-3.5"
                >
                  <div
                    aria-hidden="true"
                    data-glow-state={outlineState}
                    className="dh-outline-glow pointer-events-none absolute inset-0"
                  />

                  <svg
                    key={`${selectedTargetKey}-${selectionNonce}`}
                    aria-hidden="true"
                    viewBox={`0 0 ${outlineLayout.widthPx} ${outlineLayout.heightPx}`}
                    preserveAspectRatio="none"
                    className="pointer-events-none absolute inset-0 h-full w-full overflow-visible"
                  >
                    <path
                      d={outlinePath}
                      fill="none"
                      stroke="#2fd37a"
                      strokeWidth={2}
                      vectorEffect="non-scaling-stroke"
                      strokeDasharray={outlineLength}
                      style={{ "--dh-outline-len": String(outlineLength) } as CSSProperties}
                      className={
                        outlineState === "retracting" ? "dh-outline-retract" : "dh-outline-draw"
                      }
                    />
                  </svg>

                  <span
                    aria-live="polite"
                    data-testid="vocab-words-spoken-transcript"
                    className="relative z-10 w-full break-words [overflow-wrap:anywhere] text-left text-[22px] font-medium leading-[1.3] text-[#f4f1f0]"
                  >
                    {displayedTranscript}
                  </span>
                </div>

                {matchPct !== null && outlineLayout.pctPosition === "right" && (
                  <span
                    data-testid="vocab-words-match-pct"
                    data-pct-placement="right"
                    className="dh-simple-tabular dh-match-pct-reveal shrink-0 text-[22px] font-bold leading-none text-[#2fd37a]"
                  >
                    {matchPct}%
                  </span>
                )}
              </div>

              {outlineLayout.pctPosition === "under" && (
                <div
                  style={{
                    width: `${outlineLayout.widthPx}px`,
                    minHeight: `${outlineLayout.pctUnderReservePx}px`,
                  }}
                  className="-ml-3.5 mt-1.5 flex items-center justify-end sm:-ml-3.5"
                >
                  {matchPct !== null && (
                    <span
                      data-testid="vocab-words-match-pct"
                      data-pct-placement="under"
                      className="dh-simple-tabular dh-match-pct-reveal text-[22px] font-bold leading-none text-[#2fd37a]"
                    >
                      {matchPct}%
                    </span>
                  )}
                </div>
              )}
            </div>
          )}
        </div>

        {/* d) Bottom row: collocations/synonyms + conditional Arabic on left, Saved to My Words on right */}
        <div
          ref={bottomRowRef}
          data-testid="vocab-words-bottom-row"
          data-row-phase={rowsReturning ? "returning" : "sliding"}
          style={{
            transform: `translate3d(0, ${extraDisplacementPx}px, 0)`,
          }}
          className="dh-step4-row mt-6 flex w-full flex-wrap items-center justify-between gap-3 sm:flex-nowrap"
        >
          <div className="flex min-w-0 flex-wrap items-center gap-x-[26px] gap-y-2">
            {collocations.map((col, idx) => (
              <button
                key={idx}
                type="button"
                onClick={() => {
                  if (!sessionPaused) audioManager.speakText(col.phrase, audioSpeed);
                }}
                title={`${col.phrase} — ${col.arabic}`}
                className="inline-flex cursor-pointer items-center gap-[9px] text-left focus-visible:outline-none"
              >
                <span
                  aria-hidden="true"
                  className="inline-block h-[16px] w-[2px] shrink-0 rounded-full bg-[#2fd37a]"
                />
                <span className="text-[17px] font-medium leading-[1.2] text-[#cfc7ca] hover:text-[#f4f1f0]">
                  {col.phrase}
                </span>
              </button>
            ))}

            {showWordArabicItem && (
              <span
                data-testid="vocab-words-word-arabic"
                className="dh-ar-reveal inline-flex items-center gap-[9px]"
              >
                <span
                  aria-hidden="true"
                  className="inline-block h-[16px] w-[2px] shrink-0 rounded-full bg-[#2fd37a]"
                />
                <span
                  dir="rtl"
                  lang="ar"
                  className="dh-ar text-[18px] font-normal leading-[1.2] text-[#f4f1f0]"
                >
                  {entry.arabicTranslation}
                </span>
              </span>
            )}
          </div>

          <span className="inline-flex h-[36px] shrink-0 items-center gap-2 rounded-full border border-[#1f3a2d] bg-[#12201a] px-3.5 text-[13px] font-semibold text-[#bfe9d0]">
            <span
              aria-hidden="true"
              className="inline-flex size-[18px] shrink-0 items-center justify-center rounded-full bg-[#2fd37a] text-[#072213]"
            >
              <Check className="size-3 stroke-[3]" />
            </span>
            <span>{isAr ? "محفوظة في كلماتي" : "Saved to My Words"}</span>
          </span>
        </div>

        {visibleSpeechError && (
          <div
            style={{
              transform: `translate3d(0, ${extraDisplacementPx}px, 0)`,
            }}
            className="dh-step4-row dh-simple-card mt-3 flex w-full flex-wrap items-center justify-between gap-3 border-[#ffb454]/40 px-4 py-2 text-xs text-[#ffb454]"
          >
            <p className="leading-relaxed">{visibleSpeechError}</p>
            {speech.supported && (
              <button
                type="button"
                onClick={() => void speech.retryPermission()}
                className="dh-simple-btn dh-simple-btn-surface min-h-[36px] px-3 text-xs text-[#f4f1f0]"
              >
                <RefreshCw className="size-3.5" aria-hidden="true" />
                <span>{isAr ? "حاول مجدداً" : "Try again"}</span>
              </button>
            )}
          </div>
        )}
      </div>
    </div>
  );
}
