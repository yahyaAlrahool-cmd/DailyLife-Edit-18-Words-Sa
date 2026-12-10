import { useEffect, useMemo } from "react";
import { Check, Volume2 } from "lucide-react";
import type {
  OxfordVocabularyEntry,
  VocabCefrLevel,
  WritingExerciseItem,
  WritingItemSubmission,
} from "@/lib/simple/vocab-stage/schemas";
import type { UiLang } from "@/content/simple/ui-strings";
import { audioManager } from "@/lib/simple/audio/audio-manager";
import { StageColumns } from "@/components/simple/stage/StageColumns";

interface VocabStepWritingProps {
  cefr?: VocabCefrLevel;
  item: WritingExerciseItem;
  entries: readonly OxfordVocabularyEntry[];
  draftText: string;
  submission: WritingItemSubmission | null;
  lang: UiLang;
  showArabicHelp: boolean;
  audioSpeed: number;
  sessionPaused?: boolean;
  onTypingStateChange?: (typing: boolean) => void;
  onChangeDraft: (text: string) => void;
  onCheckWriting: (text: string) => void;
}

export function VocabStepWriting({
  cefr = "A1",
  item,
  entries,
  draftText,
  submission,
  lang,
  showArabicHelp,
  audioSpeed,
  sessionPaused = false,
  onTypingStateChange,
  onChangeDraft,
  onCheckWriting,
}: VocabStepWritingProps) {
  const isAr = lang === "ar";

  useEffect(() => {
    return () => {
      onTypingStateChange?.(false);
    };
  }, [onTypingStateChange]);

  const matchedWordSet = useMemo(() => {
    const lowerDraft = draftText.toLowerCase();
    const matched = new Set<string>();
    for (const word of item.targetWords) {
      const entry = entries.find(
        (e) =>
          e.word.toLowerCase() === word.toLowerCase() ||
          e.acceptedForms.some((f) => f.toLowerCase() === word.toLowerCase()),
      );
      const forms = entry ? entry.acceptedForms : [word];
      const hit = forms.some((f) =>
        new RegExp(`\\b${f.replace(/[.*+?^${}()|[\]\\]/g, "\\$&")}\\b`, "i").test(lowerDraft),
      );
      if (hit) matched.add(word.toLowerCase());
    }
    return matched;
  }, [draftText, entries, item.targetWords]);

  const sidePanel = (
    <div className="dh-simple-card flex flex-col gap-4 p-5 sm:p-6">
      <div className="space-y-1">
        <p className="text-[10px] font-extrabold uppercase tracking-wider text-[#2fd37a]">
          {cefr} · VOCABULARY
        </p>
        <h3 className="text-base font-extrabold text-[#f4f1f0]">
          {isAr ? "كلمات مقترحة" : "Try to use"} ({item.targetWords.length})
        </h3>
      </div>

      {item.targetWords.length > 0 && (
        <div className="flex flex-wrap items-center gap-2">
          {item.targetWords.map((word) => {
            const used = matchedWordSet.has(word.toLowerCase());
            return (
              <button
                key={word}
                type="button"
                disabled={sessionPaused}
                onClick={() => audioManager.speakText(word, audioSpeed)}
                className={`inline-flex items-center gap-1.5 rounded-full border px-3.5 py-1.5 text-sm font-semibold transition-colors ${
                  used
                    ? "border-[#2fd37a] bg-[#2fd37a]/15 text-[#2fd37a]"
                    : "border-[#2b2728] bg-[#0f0d0e] text-[#f4f1f0] hover:border-[#2fd37a]/60"
                }`}
              >
                {used ? (
                  <Check className="size-3.5 text-[#2fd37a]" aria-hidden="true" />
                ) : (
                  <Volume2 className="size-3.5 text-[#2fd37a] opacity-80" aria-hidden="true" />
                )}
                <span>{word}</span>
              </button>
            );
          })}
        </div>
      )}

      <p className="text-xs leading-relaxed text-[#a8a2a3]">
        {isAr
          ? `تم استخدام ${matchedWordSet.size} من ${item.targetWords.length} كلمات.`
          : `Click any word to hear it. ${matchedWordSet.size} of ${item.targetWords.length} used so far.`}
      </p>
    </div>
  );

  const mainPanel = (
    <div className="dh-fade-up flex h-full min-h-0 flex-col justify-center gap-4 pb-[4vh]">
      <div className="space-y-1.5">
        <p className="text-base font-bold text-[#f4f1f0] sm:text-lg">
          {isAr
            ? "اكتب فقرة قصيرة باستخدام هذه الكلمات"
            : "Write a short paragraph using these words"}
        </p>
        {(showArabicHelp || isAr) && (
          <p className="dh-ar dh-ar-reveal text-sm text-[#a8a2a3]" dir="rtl">
            اكتب فقرة قصيرة باستخدام هذه الكلمات
          </p>
        )}
      </div>

      <div className="dh-simple-card flex flex-col gap-3 p-4 sm:p-5">
        <textarea
          value={draftText}
          disabled={sessionPaused}
          onFocus={() => onTypingStateChange?.(true)}
          onBlur={() => onTypingStateChange?.(false)}
          onChange={(e) => onChangeDraft(e.target.value)}
          rows={5}
          placeholder={isAr ? "اكتب جملتين أو ثلاث جمل…" : "Write 2–3 sentences…"}
          aria-label={
            isAr
              ? "اكتب فقرة قصيرة باستخدام هذه الكلمات"
              : "Write a short paragraph using these words"
          }
          className="min-h-[148px] w-full resize-none rounded-[12px] border border-[#2b2728] bg-[#0f0d0e] p-4 text-base font-semibold leading-relaxed text-[#f4f1f0] placeholder:text-[#5d5658] focus:border-[#2fd37a] focus:outline-none sm:text-lg"
        />

        <div className="flex flex-wrap items-center justify-between gap-3">
          <div className="min-w-0 flex-1 text-xs">
            {!submission && (
              <span className="text-[#a8a2a3]">
                {matchedWordSet.size > 0
                  ? isAr
                    ? `تم استخدام ${matchedWordSet.size} من ${item.targetWords.length} كلمات`
                    : `${matchedWordSet.size} of ${item.targetWords.length} words used`
                  : isAr
                    ? "اكتب جملة واحدة على الأقل للتحقق."
                    : "Write at least a couple of sentences, then check."}
              </span>
            )}
          </div>

          <button
            type="button"
            disabled={sessionPaused || !draftText.trim()}
            onClick={() => onCheckWriting(draftText)}
            className="dh-simple-btn dh-simple-btn-primary min-h-[42px] px-5 text-xs font-bold"
          >
            {isAr ? "تحقق" : "Check"}
          </button>
        </div>
      </div>

      {submission && (
        <div
          className={`dh-fade-up dh-simple-card flex flex-col gap-3 p-4 sm:p-5 ${
            submission.issuesEn.length === 0 ? "border-[#2fd37a]/50" : "border-[#2b2728]"
          }`}
        >
          {submission.issuesEn.length === 0 ? (
            <p className="text-sm font-bold text-[#2fd37a]">
              {isAr
                ? "كتابة جميلة وواضحة! أحسنت توظيف الكلمات."
                : "Clear, natural writing! Nice use of your words."}
            </p>
          ) : (
            <ul className="space-y-1.5 text-xs sm:text-sm">
              {(isAr ? submission.issuesAr : submission.issuesEn).slice(0, 3).map((issue, idx) => (
                <li key={idx} className="text-[#f4f1f0]">
                  <span className="mr-1.5 text-[#ff5d5d]">•</span>
                  {issue}
                </li>
              ))}
            </ul>
          )}

          {submission.correctedExampleEn && (
            <div className="rounded-[12px] border border-[#2b2728] bg-[#0f0d0e] p-3.5">
              <div className="flex items-center justify-between gap-2">
                <p className="text-xs font-semibold text-[#a8a2a3]">
                  {isAr ? "صياغة مقترحة واضحة" : "Suggested clean version"}
                </p>
                <button
                  type="button"
                  disabled={sessionPaused}
                  onClick={() => audioManager.speakText(submission.correctedExampleEn, audioSpeed)}
                  aria-label={isAr ? "استمع للصياغة المقترحة" : "Listen to suggested version"}
                  className="inline-flex items-center gap-1 rounded-full border border-[#2b2728] px-2.5 py-1 text-[11px] font-semibold text-[#2fd37a] hover:border-[#2fd37a]"
                >
                  <Volume2 className="size-3" aria-hidden="true" />
                  <span>{isAr ? "استمع" : "Listen"}</span>
                </button>
              </div>
              <p className="mt-1.5 text-sm leading-relaxed text-[#f4f1f0]">
                {submission.correctedExampleEn}
              </p>
              {(showArabicHelp || isAr) && submission.correctedExampleAr && (
                <p className="dh-ar dh-ar-reveal mt-1 text-xs text-[#a8a2a3]" dir="rtl">
                  {submission.correctedExampleAr}
                </p>
              )}
            </div>
          )}
        </div>
      )}
    </div>
  );

  return <StageColumns main={mainPanel} side={sidePanel} />;
}
