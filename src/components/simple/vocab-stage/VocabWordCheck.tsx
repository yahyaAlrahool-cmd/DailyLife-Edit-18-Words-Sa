import { useCallback, useEffect, useRef, useState } from "react";
import { Volume2 } from "lucide-react";
import { StageRoot } from "@/components/simple/stage/StageRoot";
import { StageHeader } from "@/components/simple/stage/StageHeader";
import { StageBody } from "@/components/simple/stage/StageBody";
import { StageFooter } from "@/components/simple/stage/StageFooter";
import { audioManager } from "@/lib/simple/audio/audio-manager";
import { enterFullscreenSafely, exitFullscreenSafely } from "@/lib/simple/fullscreen";
import type { OxfordVocabularyEntry, VocabCefrLevel } from "@/lib/simple/vocab-stage/schemas";
import type { MotionSetting } from "@/lib/simple/schemas";
import type { UiLang } from "@/content/simple/ui-strings";

interface VocabWordCheckProps {
  cefr: VocabCefrLevel;
  entries: readonly OxfordVocabularyEntry[];
  cursor: number;
  knownIds: readonly string[];
  placementDone: boolean;
  lang: UiLang;
  motion: MotionSetting;
  audioSpeed: number;
  onAnswerWord: (entryId: string, known: boolean, nextCursor: number, finished: boolean) => void;
  onUndoWord: () => void;
  onRestartCheck: () => void;
  onFinishSummary: () => void;
  onExit: () => void;
}

export function VocabWordCheck({
  cefr,
  entries,
  cursor,
  knownIds,
  placementDone,
  lang,
  motion,
  audioSpeed,
  onAnswerWord,
  onUndoWord,
  onRestartCheck,
  onFinishSummary,
  onExit,
}: VocabWordCheckProps) {
  const isAr = lang === "ar";
  const total = entries.length;
  const isDoneScreen = placementDone || cursor >= total;
  const safeIdx = Math.max(0, Math.min(total - 1, cursor));
  const current = entries[safeIdx];

  const containerRef = useRef<HTMLDivElement | null>(null);
  const [isFullscreenActive, setIsFullscreenActive] = useState(false);

  const handleMark = useCallback(
    (known: boolean) => {
      if (!current || isDoneScreen) return;
      audioManager.stop();
      const nextCursor = safeIdx + 1;
      const finished = nextCursor >= total;
      onAnswerWord(current.id, known, nextCursor, finished);
    },
    [current, isDoneScreen, onAnswerWord, safeIdx, total],
  );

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

  useEffect(() => {
    if (typeof document === "undefined") return;
    const onFsChange = () => {
      setIsFullscreenActive(Boolean(document.fullscreenElement));
    };
    document.addEventListener("fullscreenchange", onFsChange);
    return () => document.removeEventListener("fullscreenchange", onFsChange);
  }, []);

  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.metaKey || e.ctrlKey || e.altKey) return;
      const target = e.target as HTMLElement | null;
      if (target && (target.tagName === "INPUT" || target.tagName === "TEXTAREA")) return;

      if (e.key === "ArrowLeft" && !isDoneScreen) {
        e.preventDefault();
        audioManager.stop();
        if (safeIdx <= 0) {
          void exitFullscreenSafely();
          onExit();
        } else {
          onUndoWord();
        }
        return;
      }

      if (isDoneScreen) return;
      if (e.key === "y" || e.key === "Y") {
        e.preventDefault();
        handleMark(true);
      } else if (e.key === "n" || e.key === "N") {
        e.preventDefault();
        handleMark(false);
      }
    };
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, [handleMark, isDoneScreen, onExit, onUndoWord, safeIdx]);

  useEffect(() => {
    return () => {
      audioManager.stop();
    };
  }, []);

  const handleExit = () => {
    audioManager.stop();
    void exitFullscreenSafely();
    onExit();
  };

  if (isDoneScreen || !current) {
    const knownCount = knownIds.length;
    const toLearnCount = Math.max(0, total - knownCount);

    return (
      <StageRoot ref={containerRef} motion={motion} stepKey="word-check-done">
        <StageHeader
          progressFraction={1}
          stepBadge={isAr ? "الخطوة 1 من 6" : "Step 1 of 6"}
          stepTitle={isAr ? `اختبار الكلمات · ${cefr}` : `Word check · ${cefr}`}
          uiLang={lang}
          isFullscreen={isFullscreenActive}
          onToggleFullscreen={() => void toggleFullscreen()}
          onExit={handleExit}
          exitLabel={isAr ? "خروج" : "Exit"}
        />

        <StageBody centerShort>
          <div className="dh-fade-up mx-auto flex max-w-xl flex-col items-center justify-center text-center">
            <h1 className="dh-simple-tabular text-3xl font-extrabold tracking-tight text-[#f4f1f0] sm:text-4xl">
              {isAr
                ? `${knownCount} معروفة · ${toLearnCount} للتعلم`
                : `${knownCount} known · ${toLearnCount} to learn`}
            </h1>
            <p className="dh-ar mt-3 text-sm text-[#a8a2a3]" dir="rtl">
              ستبدأ بالكلمات التي لا تعرفها بنفس ترتيب القائمة.
            </p>
          </div>
        </StageBody>

        <StageFooter
          uiLang={lang}
          footerState={{
            backLabel: isAr ? "إعادة الفحص" : "Back",
            onBack: () => {
              audioManager.stop();
              onRestartCheck();
            },
            centerStat: isAr ? "تم" : "Done",
            primaryLabel: isAr ? "متابعة" : "Continue",
            onPrimary: () => {
              audioManager.stop();
              void exitFullscreenSafely();
              onFinishSummary();
            },
            hideArrowHint: true,
          }}
        />
      </StageRoot>
    );
  }

  return (
    <StageRoot ref={containerRef} motion={motion} stepKey={`word-check-${current.id}`}>
      <StageHeader
        progressFraction={total > 0 ? Math.max(0.04, safeIdx / total) : 0.04}
        stepBadge={isAr ? "الخطوة 1 من 6" : "Step 1 of 6"}
        stepTitle={isAr ? `اختبار الكلمات · ${cefr}` : `Word check · ${cefr}`}
        uiLang={lang}
        isFullscreen={isFullscreenActive}
        onToggleFullscreen={() => void toggleFullscreen()}
        onExit={handleExit}
        exitLabel={isAr ? "خروج" : "Exit"}
      />

      <StageBody centerShort>
        <div
          key={current.id}
          className="dh-fade-up mx-auto flex w-full max-w-2xl flex-col items-center justify-center text-center"
        >
          <p className="text-xs font-bold tracking-wide text-[#a8a2a3]">
            {current.partOfSpeech} · {current.ipa}
          </p>

          <h1 className="mt-2.5 text-5xl font-extrabold leading-none tracking-tight text-[#f4f1f0] sm:text-7xl lg:text-[96px]">
            {current.word}
          </h1>

          <button
            type="button"
            onClick={() => audioManager.speakText(current.word, audioSpeed)}
            className="dh-simple-btn dh-simple-btn-surface mt-5 min-h-[42px] px-4 text-xs"
          >
            <Volume2 className="size-4 text-[#2fd37a]" aria-hidden="true" />
            <span>{isAr ? "استمع" : "Listen"}</span>
          </button>

          <p className="mt-7 max-w-[600px] text-base font-bold leading-snug text-[#f4f1f0] sm:text-xl">
            Do you know this word completely, with its meaning, pronunciation and usage, and can you
            recall it?
          </p>
          <p className="dh-ar mt-1.5 text-sm text-[#a8a2a3]" dir="rtl">
            هل تعرف هذه الكلمة تمامًا بكل تفاصيلها وتستحضرها؟
          </p>

          <div className="mt-7 flex flex-wrap items-center justify-center gap-3.5">
            <button
              type="button"
              onClick={() => handleMark(true)}
              className="dh-simple-btn dh-simple-btn-primary min-h-[54px] min-w-[140px] rounded-[12px] text-base font-bold sm:min-w-[170px]"
            >
              Yes · نعم
            </button>
            <button
              type="button"
              onClick={() => handleMark(false)}
              className="dh-simple-btn dh-simple-btn-surface min-h-[54px] min-w-[140px] rounded-[12px] text-base font-semibold sm:min-w-[170px]"
            >
              No · لا
            </button>
          </div>
        </div>
      </StageBody>

      <StageFooter
        uiLang={lang}
        footerState={{
          backLabel: isAr ? "السابق" : "Back",
          onBack: () => {
            audioManager.stop();
            if (safeIdx <= 0) {
              handleExit();
            } else {
              onUndoWord();
            }
          },
          centerStat: isAr
            ? `الكلمة ${safeIdx + 1} من ${total}`
            : `Word ${safeIdx + 1} of ${total}`,
          hidePrimary: true,
          hideArrowHint: true,
        }}
      />
    </StageRoot>
  );
}
