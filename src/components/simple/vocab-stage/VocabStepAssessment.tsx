import { useCallback, useEffect, useState } from "react";
import { Check, Volume2 } from "lucide-react";
import type { VocabAssessmentItem } from "@/lib/simple/vocab-stage/schemas";
import type { UiLang } from "@/content/simple/ui-strings";
import { audioManager } from "@/lib/simple/audio/audio-manager";
import { useRegisterSessionFooter } from "@/components/simple/SessionWorkspaceContext";

interface VocabStepAssessmentProps {
  items: readonly VocabAssessmentItem[];
  answers: Readonly<Record<string, number>>;
  lang: UiLang;
  audioSpeed: number;
  showArabicHelp: boolean;
  sessionPaused?: boolean;
  sessionModalOpen?: boolean;
  onSelectAnswer: (itemId: string, optionIndex: number) => void;
  onBackStep: () => void;
  onFinishAssessment: () => void;
}

const OPTION_LETTERS = ["A", "B", "C", "D"] as const;

export function VocabStepAssessment({
  items,
  answers,
  lang,
  audioSpeed,
  showArabicHelp,
  sessionPaused = false,
  sessionModalOpen = false,
  onSelectAnswer,
  onBackStep,
  onFinishAssessment,
}: VocabStepAssessmentProps) {
  const isAr = lang === "ar";
  const [questionIdx, setQuestionIdx] = useState(0);

  useEffect(() => {
    return () => {
      audioManager.stop();
    };
  }, []);

  const safeIdx = Math.max(0, Math.min(Math.max(0, items.length - 1), questionIdx));
  const currentItem = items[safeIdx];
  const selectedOption = currentItem ? answers[currentItem.id] : undefined;
  const answeredCount = items.filter((item) => typeof answers[item.id] === "number").length;
  const isLast = safeIdx >= items.length - 1;
  const allAnswered = items.length > 0 && answeredCount === items.length;

  const handleBack = useCallback(() => {
    audioManager.stop();
    if (safeIdx > 0) {
      setQuestionIdx((i) => Math.max(0, i - 1));
    } else {
      onBackStep();
    }
  }, [onBackStep, safeIdx]);

  const handlePrimary = useCallback(() => {
    audioManager.stop();
    if (!currentItem) {
      onFinishAssessment();
      return;
    }
    if (!isLast) {
      setQuestionIdx((i) => Math.min(items.length - 1, i + 1));
      return;
    }
    if (allAnswered) {
      onFinishAssessment();
    }
  }, [allAnswered, currentItem, isLast, items.length, onFinishAssessment]);

  const jumpPage = useCallback((idx: number) => {
    audioManager.stop();
    setQuestionIdx(idx);
  }, []);

  useRegisterSessionFooter(
    {
      backLabel: isAr ? "السابق" : "Back",
      onBack: handleBack,
      primaryLabel: isLast
        ? isAr
          ? "إنهاء التقييم"
          : "Finish assessment"
        : isAr
          ? "التالي"
          : "Next",
      primaryDisabled: isLast ? !allAnswered : typeof selectedOption !== "number",
      onPrimary: handlePrimary,
      centerStat: isAr
        ? `السؤال ${safeIdx + 1} من ${Math.max(1, items.length)}`
        : `Question ${safeIdx + 1} of ${Math.max(1, items.length)}`,
      pageIndex: safeIdx,
      totalPages: items.length,
      onJumpPage: jumpPage,
      modalOpen: sessionModalOpen,
      hideArrowHint: true,
    },
    [
      allAnswered,
      handleBack,
      handlePrimary,
      isAr,
      isLast,
      items.length,
      jumpPage,
      safeIdx,
      selectedOption,
      sessionModalOpen,
    ],
  );

  if (!currentItem) {
    return (
      <div
        data-testid="vocab-assessment-root"
        className="mx-auto flex h-full max-w-2xl items-center justify-center py-8 text-center"
      >
        <div className="dh-simple-card w-full space-y-4 p-6">
          <h2 className="text-xl font-extrabold text-[#ffffff]">
            {isAr ? "التقييم النهائي للمفردات" : "Final Vocabulary Assessment"}
          </h2>
          <p className="text-sm text-[#a8a2a3]">
            {isAr
              ? "اكتملت مراجعة المفردات. انتقل لعرض التقرير."
              : "Vocabulary check is ready. Continue to view your session report."}
          </p>
        </div>
      </div>
    );
  }

  const kindBadge =
    currentItem.kind === "meaning_mcq"
      ? isAr
        ? "المعنى"
        : "Meaning Recall"
      : currentItem.kind === "example_cloze"
        ? isAr
          ? "إكمال الجملة"
          : "Context Usage"
        : isAr
          ? "تعبير شائع"
          : "Natural Collocation";

  return (
    <div
      data-testid="vocab-assessment-root"
      className="mx-auto flex h-full w-full max-w-2xl flex-col justify-center py-4"
    >
      <div className="dh-fade-up dh-simple-card space-y-5 p-6 sm:p-8">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <span className="inline-flex items-center rounded-full border border-[#2fd37a]/40 bg-[#2fd37a]/10 px-3 py-1 text-xs font-extrabold text-[#2fd37a]">
            {kindBadge}
          </span>
          <span className="text-xs font-semibold text-[#a8a2a3]">
            {answeredCount}/{items.length} {isAr ? "مُجاب" : "answered"}
          </span>
        </div>

        <div className="space-y-2">
          <div className="flex items-start justify-between gap-3">
            <h2
              dir={isAr ? "rtl" : "ltr"}
              className={`text-xl font-extrabold leading-snug text-[#ffffff] sm:text-2xl ${
                isAr ? "dh-ar" : ""
              }`}
            >
              {isAr ? currentItem.promptAr : currentItem.promptEn}
            </h2>
            <button
              type="button"
              disabled={sessionPaused}
              onClick={() =>
                audioManager.speakText(
                  currentItem.contextSentenceEn ?? currentItem.word,
                  audioSpeed,
                )
              }
              aria-label={`Listen to ${currentItem.word}`}
              className="flex size-10 shrink-0 cursor-pointer items-center justify-center rounded-full border border-[#2b2728] bg-[#141112] text-[#2fd37a] hover:border-[#2fd37a]"
            >
              <Volume2 className="size-4" aria-hidden="true" />
            </button>
          </div>

          {showArabicHelp && !isAr && (
            <p dir="rtl" className="dh-ar text-sm text-[#a8a2a3]">
              {currentItem.promptAr}
            </p>
          )}

          {currentItem.contextSentenceEn && (
            <p className="rounded-[14px] border border-[#2b2728] bg-[#141112] px-4 py-3 text-base font-medium leading-relaxed text-[#f4f1f0]">
              {currentItem.contextSentenceEn}
            </p>
          )}
        </div>

        <div className="grid gap-2.5" role="radiogroup" aria-label={currentItem.promptEn}>
          {currentItem.options.map((opt, idx) => {
            const isSelected = selectedOption === idx;
            return (
              <button
                key={`${currentItem.id}-${idx}`}
                type="button"
                role="radio"
                aria-checked={isSelected}
                data-testid={`vocab-assess-option-${idx}`}
                onClick={() => onSelectAnswer(currentItem.id, idx)}
                className={`flex w-full cursor-pointer items-center justify-between gap-3 rounded-[14px] border px-4 py-3.5 text-left transition-colors focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#2fd37a] ${
                  isSelected
                    ? "border-[#2fd37a] bg-[#2fd37a]/15 text-[#ffffff]"
                    : "border-[#2b2728] bg-[#141112] text-[#e9e4e6] hover:border-[#524b4e]"
                }`}
              >
                <div className="flex items-center gap-3">
                  <span
                    className={`flex size-7 shrink-0 items-center justify-center rounded-full text-xs font-extrabold ${
                      isSelected
                        ? "bg-[#2fd37a] text-[#06150d]"
                        : "border border-[#332e30] bg-[#1b1819] text-[#a8a2a3]"
                    }`}
                  >
                    {OPTION_LETTERS[idx] ?? idx + 1}
                  </span>
                  <span className="text-sm font-semibold sm:text-base">{opt}</span>
                </div>
                {isSelected && (
                  <Check className="size-4 shrink-0 text-[#2fd37a]" aria-hidden="true" />
                )}
              </button>
            );
          })}
        </div>
      </div>
    </div>
  );
}
