import { useCallback, useEffect, useRef, useState } from "react";
import { StageRoot } from "@/components/simple/stage/StageRoot";
import { StageHeader } from "@/components/simple/stage/StageHeader";
import { StageBody } from "@/components/simple/stage/StageBody";
import { StageFooter } from "@/components/simple/stage/StageFooter";
import { enterFullscreenSafely, exitFullscreenSafely } from "@/lib/simple/fullscreen";
import type { MotionSetting } from "@/lib/simple/schemas";
import type { OxfordVocabularyEntry } from "@/lib/simple/vocab-stage/schemas";
import type { UiLang } from "@/content/simple/ui-strings";

interface VocabPickCountProps {
  maxCount: number;
  initialCount: number;
  isRevision: boolean;
  eligibleEntries?: readonly OxfordVocabularyEntry[];
  lang: UiLang;
  motion: MotionSetting;
  onStart: (count: number) => void;
  onBack: () => void;
}

export function VocabPickCount({
  maxCount,
  initialCount,
  isRevision,
  eligibleEntries = [],
  lang,
  motion,
  onStart,
  onBack,
}: VocabPickCountProps) {
  const isAr = lang === "ar";
  const safeMax = Math.max(1, maxCount);
  const clampedInitial = Math.max(1, Math.min(safeMax, Math.round(initialCount) || 1));

  const [rawValue, setRawValue] = useState(String(clampedInitial));
  const [isFullscreenActive, setIsFullscreenActive] = useState(false);
  const containerRef = useRef<HTMLDivElement | null>(null);

  useEffect(() => {
    if (typeof document === "undefined") return;
    const onFsChange = () => {
      setIsFullscreenActive(Boolean(document.fullscreenElement));
    };
    document.addEventListener("fullscreenchange", onFsChange);
    return () => document.removeEventListener("fullscreenchange", onFsChange);
  }, []);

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

  const trimmed = rawValue.trim();
  const parsed = Number(trimmed);
  const isWhole = trimmed.length > 0 && /^\d+$/.test(trimmed) && Number.isInteger(parsed);
  const isOverMax = isWhole && parsed > safeMax;
  const isValidInteger = isWhole && parsed >= 1 && parsed <= safeMax;

  const validationMessage = !isValidInteger
    ? isOverMax
      ? isAr
        ? `المتبقي ${safeMax} كلمة فقط في هذا المستوى. اختر رقماً من 1 إلى ${safeMax}.`
        : `Only ${safeMax} words remaining in this level. Choose 1 to ${safeMax}.`
      : isAr
        ? `أدخل رقماً صحيحاً بين 1 و ${safeMax}.`
        : `Enter a whole number between 1 and ${safeMax}.`
    : null;

  const stepValue = (delta: number) => {
    const base = isValidInteger ? parsed : clampedInitial;
    const next = Math.max(1, Math.min(safeMax, base + delta));
    setRawValue(String(next));
  };

  const handleConfirm = () => {
    if (!isValidInteger) return;
    onStart(parsed);
  };

  const handleBackExit = () => {
    void exitFullscreenSafely();
    onBack();
  };

  const previewSlice =
    isValidInteger && eligibleEntries.length > 0 ? eligibleEntries.slice(0, parsed) : [];

  return (
    <StageRoot ref={containerRef} motion={motion} stepKey="pick-count">
      <StageHeader
        progressFraction={0.05}
        stepBadge={isAr ? "الخطوة 1 من 6" : "Step 1 of 6"}
        stepTitle={isAr ? "الكلمات" : "Words"}
        uiLang={lang}
        isFullscreen={isFullscreenActive}
        onToggleFullscreen={() => void toggleFullscreen()}
        onExit={handleBackExit}
        exitLabel={isAr ? "خروج" : "Exit"}
      />

      <StageBody centerShort>
        <div className="dh-fade-up mx-auto flex w-full max-w-2xl flex-col items-center justify-center text-center">
          <h1 className="text-2xl font-extrabold tracking-tight text-[#f4f1f0] sm:text-3xl">
            How many words will you learn today?
          </h1>
          <p className="dh-ar mt-2 text-sm text-[#a8a2a3]" dir="rtl">
            كم كلمة راح تتعلم اليوم؟
          </p>

          <div className="mt-7 flex items-center justify-center gap-5 sm:gap-7">
            <button
              type="button"
              aria-label={isAr ? "إنقاص العدد" : "Decrease word count"}
              onClick={() => stepValue(-1)}
              disabled={isValidInteger && parsed <= 1}
              className="dh-simple-btn dh-simple-btn-surface h-12 w-12 rounded-[12px] p-0 text-2xl font-bold"
            >
              −
            </button>

            <input
              type="number"
              inputMode="numeric"
              min={1}
              max={safeMax}
              step={1}
              aria-label={isAr ? "عدد الكلمات لليوم" : "Number of words to learn today"}
              value={rawValue}
              onChange={(e) => setRawValue(e.target.value)}
              onKeyDown={(e) => {
                if (e.key === "Enter" && isValidInteger) {
                  e.preventDefault();
                  handleConfirm();
                }
              }}
              className="dh-simple-tabular w-36 border-0 border-b-2 border-[#2fd37a] bg-transparent pb-1 text-center text-6xl font-extrabold leading-none text-[#f4f1f0] focus:outline-none sm:w-48 sm:text-[84px] [appearance:textfield] [&::-webkit-inner-spin-button]:appearance-none [&::-webkit-outer-spin-button]:appearance-none"
            />

            <button
              type="button"
              aria-label={isAr ? "زيادة العدد" : "Increase word count"}
              onClick={() => stepValue(1)}
              disabled={isValidInteger && parsed >= safeMax}
              className="dh-simple-btn dh-simple-btn-surface h-12 w-12 rounded-[12px] p-0 text-2xl font-bold"
            >
              +
            </button>
          </div>

          {validationMessage && (
            <p role="alert" className="mt-3 text-xs font-semibold text-[#ff5d5d]">
              {validationMessage}
            </p>
          )}

          <p className="mt-4 text-xs text-[#a8a2a3] sm:text-sm">
            {isRevision
              ? isAr
                ? `اختر أي رقم حتى ${safeMax} للمراجعة من بداية القائمة.`
                : `Any number up to ${safeMax}. Revision starts cleanly from the word list.`
              : isAr
                ? `أي رقم حتى ${safeMax}. تتبع الكلمات ترتيب القائمة مع تخطي ما تعرفه.`
                : `Any number up to ${safeMax}. Words follow the list order, skipping the ones you know.`}
          </p>

          {previewSlice.length > 0 && (
            <p className="mt-2.5 max-w-lg truncate text-xs text-[#a8a2a3]">
              {previewSlice
                .slice(0, 6)
                .map((e) => `#${e.order} ${e.word}`)
                .join(" · ")}
              {previewSlice.length > 6 ? ` · +${previewSlice.length - 6}` : ""}
            </p>
          )}
        </div>
      </StageBody>

      <StageFooter
        uiLang={lang}
        footerState={{
          backLabel: isAr ? "السابق" : "Back",
          onBack: handleBackExit,
          centerStat: isRevision
            ? isAr
              ? `${safeMax} كلمة للمراجعة`
              : `${safeMax} words available`
            : isAr
              ? `${safeMax} كلمة متبقية`
              : `${safeMax} words remaining`,
          primaryLabel: isAr ? "ابدأ" : "Start",
          primaryDisabled: !isValidInteger,
          onPrimary: handleConfirm,
          hideArrowHint: true,
        }}
      />
    </StageRoot>
  );
}
