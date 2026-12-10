import {
  useCallback,
  useEffect,
  useLayoutEffect,
  useMemo,
  useRef,
  type CSSProperties,
} from "react";
import type {
  ConnectedReadingArtifact,
  OxfordVocabularyEntry,
} from "@/lib/simple/vocab-stage/schemas";
import type { UiLang } from "@/content/simple/ui-strings";
import { audioManager } from "@/lib/simple/audio/audio-manager";
import { safeCancelSynth } from "@/lib/simple/audio/safe-start";
import {
  DEFAULT_PICK_COLUMN_WIDTH_PX,
  TEXT_SIZE_DEFAULT_LEVEL,
  clampTextSizeLevel,
  measureParagraphLastLineAlignment,
  textSizeLevelToPx,
} from "@/lib/simple/pick-words-layout";
import { useSimpleStoreActions, useSimpleStoreSelector } from "@/lib/simple/store/useSimpleStore";

const useIsomorphicLayoutEffect = typeof window !== "undefined" ? useLayoutEffect : useEffect;

function cancelAllSpeech(): void {
  audioManager.stop();
  if (typeof window !== "undefined" && "speechSynthesis" in window) {
    try {
      safeCancelSynth(window.speechSynthesis as unknown as never);
    } catch {
      // ignore speechSynthesis cancel errors in restricted environments
    }
  }
}

interface VocabStepReadingProps {
  reading: ConnectedReadingArtifact;
  entries?: readonly OxfordVocabularyEntry[];
  lang: UiLang;
  audioSpeed?: number;
  textSizeLevel?: number;
  showArabicHelp: boolean;
  listened?: boolean;
  sessionPaused?: boolean;
  onChangeTextSizeLevel?: (nextLevel: number) => void;
  onMarkListened?: () => void;
}

export function VocabStepReading({
  reading,
  textSizeLevel: propTextSizeLevel,
  showArabicHelp,
  onChangeTextSizeLevel,
}: VocabStepReadingProps) {
  const storeTextSizeLevel = useSimpleStoreSelector(
    (s) => s.settings.textSizeLevel ?? TEXT_SIZE_DEFAULT_LEVEL,
  );
  const { updateSettings } = useSimpleStoreActions();

  const effectiveSizeLevel = clampTextSizeLevel(propTextSizeLevel ?? storeTextSizeLevel);
  const fontSizePx = textSizeLevelToPx(effectiveSizeLevel);
  const fontStyle: CSSProperties = useMemo(() => ({ fontSize: `${fontSizePx}px` }), [fontSizePx]);

  const setTextSizeLevel = useCallback(
    (nextLevel: number) => {
      const clamped = clampTextSizeLevel(nextLevel);
      if (onChangeTextSizeLevel) {
        onChangeTextSizeLevel(clamped);
      } else {
        void updateSettings({ textSizeLevel: clamped });
      }
    },
    [onChangeTextSizeLevel, updateSettings],
  );

  const paragraphs = reading.paragraphs;

  const rootRef = useRef<HTMLDivElement | null>(null);
  const scrollZoneRef = useRef<HTMLDivElement | null>(null);
  const columnRef = useRef<HTMLDivElement | null>(null);

  useEffect(() => {
    cancelAllSpeech();
    return () => {
      cancelAllSpeech();
    };
  }, [reading.cacheKey]);

  // Re-check justify last-line alignment on mount, resize, or Aa text size change
  useIsomorphicLayoutEffect(() => {
    if (showArabicHelp) return;
    const syncLastLines = () => {
      const zoneEl = scrollZoneRef.current;
      if (!zoneEl) return;
      const colWidth =
        columnRef.current?.clientWidth || zoneEl.clientWidth || DEFAULT_PICK_COLUMN_WIDTH_PX;
      const pEls = zoneEl.querySelectorAll<HTMLElement>("[data-pick-para]");
      for (const pEl of pEls) {
        measureParagraphLastLineAlignment(pEl, colWidth);
      }
    };

    syncLastLines();

    if (typeof window !== "undefined") {
      window.addEventListener("resize", syncLastLines);
    }

    const colEl = columnRef.current;
    const observer =
      typeof ResizeObserver === "function" && colEl
        ? new ResizeObserver(() => {
            syncLastLines();
          })
        : null;
    if (observer && colEl) {
      observer.observe(colEl);
    }

    return () => {
      observer?.disconnect();
      if (typeof window !== "undefined") {
        window.removeEventListener("resize", syncLastLines);
      }
    };
  }, [paragraphs, fontSizePx, showArabicHelp]);

  // Support Ctrl++/Ctrl+-/Ctrl+wheel text size shortcuts
  useEffect(() => {
    if (typeof window === "undefined") return;

    const onKeyDown = (event: KeyboardEvent) => {
      if ((event.ctrlKey || event.metaKey) && !event.altKey) {
        if (
          event.key === "+" ||
          event.key === "=" ||
          event.code === "Equal" ||
          event.code === "NumpadAdd"
        ) {
          event.preventDefault();
          setTextSizeLevel(effectiveSizeLevel + 1);
          return;
        }
        if (
          event.key === "-" ||
          event.key === "_" ||
          event.code === "Minus" ||
          event.code === "NumpadSubtract"
        ) {
          event.preventDefault();
          setTextSizeLevel(effectiveSizeLevel - 1);
        }
      }
    };

    const onWheel = (event: WheelEvent) => {
      if (event.ctrlKey || event.metaKey) {
        event.preventDefault();
        if (event.deltaY < 0) {
          setTextSizeLevel(effectiveSizeLevel + 1);
        } else if (event.deltaY > 0) {
          setTextSizeLevel(effectiveSizeLevel - 1);
        }
      }
    };

    window.addEventListener("keydown", onKeyDown);
    window.addEventListener("wheel", onWheel, { passive: false });
    return () => {
      window.removeEventListener("keydown", onKeyDown);
      window.removeEventListener("wheel", onWheel);
    };
  }, [effectiveSizeLevel, setTextSizeLevel]);

  return (
    <div
      ref={rootRef}
      data-testid="vocab-reading-root"
      dir="ltr"
      className="relative flex h-full min-h-0 w-full flex-col overflow-visible"
    >
      <div
        ref={scrollZoneRef}
        data-testid="vocab-reading-text-surface"
        dir="ltr"
        className="dh-read-scroll-zone flex-1 min-h-0 select-none"
      >
        <div ref={columnRef} className="dh-pick-column">
          {paragraphs.map((para, pIdx) => {
            const isArMode = Boolean(showArabicHelp && para.arabic);
            return (
              <p
                key={para.id}
                data-pick-para={pIdx}
                dir={isArMode ? "rtl" : "ltr"}
                lang={isArMode ? "ar" : "en"}
                className={isArMode ? "dh-pick-paragraph dh-ar" : "dh-pick-paragraph"}
                style={fontStyle}
              >
                {isArMode ? para.arabic : para.text}
              </p>
            );
          })}
        </div>
      </div>

      {/* Static bottom gradient matching StageStep6Read without microphone controls */}
      <div
        aria-hidden="true"
        data-testid="vocab-reading-gradient"
        className="dh-read-gradient pointer-events-none absolute -inset-x-10 -bottom-3 z-10 lg:-bottom-4"
      />
    </div>
  );
}
