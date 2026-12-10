import { Volume2 } from "lucide-react";
import { getOxfordA1EntriesByIds } from "@/content/simple/vocab/oxford-a1-first-50";
import type { VocabStageReport } from "@/lib/simple/vocab-stage/schemas";
import type { UiLang } from "@/content/simple/ui-strings";
import { audioManager } from "@/lib/simple/audio/audio-manager";

interface VocabStepReportProps {
  report: VocabStageReport;
  lang: UiLang;
  audioSpeed: number;
  readingWpm?: number | null;
  onPracticeReviewWord?: (entryId: string) => void;
  onStartNextGroup?: () => void;
  onBackToHub?: () => void;
}

export function VocabStepReport({
  report,
  lang,
  audioSpeed,
  readingWpm = null,
  onPracticeReviewWord,
}: VocabStepReportProps) {
  const isAr = lang === "ar";
  const reviewEntries = getOxfordA1EntriesByIds(report.needsReviewEntryIds);

  return (
    <div className="dh-fade-up mx-auto flex w-full max-w-[660px] flex-col justify-center py-2">
      <div className="dh-simple-card rounded-[24px] border border-[#2b2728] bg-[#1b1819] p-6 sm:p-9">
        {/* Card top bar matching Stages report layout */}
        <div className="flex flex-wrap items-center justify-between gap-2">
          <span className="text-sm font-bold tracking-wide text-[#a8a2a3]">
            {isAr ? "جلسة اليوم" : "TODAY'S SESSION"}
          </span>
          <span className="inline-flex h-8 items-center rounded-full border border-[#1f3a2d] bg-[#12201a] px-3.5 text-xs font-bold text-[#bfe9d0]">
            {isAr ? `${report.wordCount} كلمة` : `${report.wordCount} words`}
          </span>
        </div>

        {/* 3 primary headline metrics */}
        <div className="my-7 grid grid-cols-3 gap-3 text-center">
          <div>
            <p className="dh-simple-tabular text-2xl font-extrabold text-[#f4f1f0] sm:text-4xl">
              {report.wordsCompletedCount}/{report.wordsTotalCount}
            </p>
            <p className="mt-1 text-xs font-semibold text-[#a8a2a3]">
              {isAr ? "الكلمات المنجزة" : "Words completed"}
            </p>
          </div>

          <div>
            <p className="dh-simple-tabular text-2xl font-extrabold text-[#f4f1f0] sm:text-4xl">
              {readingWpm && readingWpm > 0 ? `${readingWpm} wpm` : "—"}
            </p>
            <p className="mt-1 text-xs font-semibold text-[#a8a2a3]">
              {isAr ? "سرعة القراءة" : "Reading pace"}
            </p>
          </div>

          <div>
            <p
              className={`dh-simple-tabular text-2xl font-extrabold sm:text-4xl ${
                report.speakingScorePct !== null ? "text-[#2fd37a]" : "text-[#f4f1f0]"
              }`}
            >
              {report.speakingScorePct !== null ? `${report.speakingScorePct}%` : "—"}
            </p>
            <p className="mt-1 text-xs font-semibold text-[#a8a2a3]">
              {isAr ? "النطق الصوتي" : "Pronunciation"}
            </p>
          </div>
        </div>

        {/* Needs Practice clickable word chips */}
        {reviewEntries.length > 0 && (
          <div className="mt-5">
            <h5 className="text-xs font-bold uppercase tracking-wider text-[#a8a2a3]">
              {isAr ? "كلمات تحتاج مزيداً من التدريب" : "NEEDS PRACTICE"}
            </h5>
            <div className="mt-2 flex flex-wrap gap-2">
              {reviewEntries.slice(0, 6).map((entry) => (
                <button
                  key={entry.id}
                  type="button"
                  onClick={() => {
                    audioManager.speakText(entry.word, audioSpeed);
                    onPracticeReviewWord?.(entry.id);
                  }}
                  className="inline-flex items-center gap-1.5 rounded-full border border-[#1f3a2d] bg-[#12201a] px-3.5 py-1.5 text-xs font-bold text-[#bfe9d0] transition-colors hover:border-[#2fd37a]"
                >
                  <Volume2 className="size-3 text-[#2fd37a]" aria-hidden="true" />
                  <span>{entry.word}</span>
                </button>
              ))}
            </div>
          </div>
        )}

        {/* Tip section */}
        <div className="mt-5 space-y-1.5">
          <h5 className="text-xs font-bold uppercase tracking-wider text-[#a8a2a3]">
            {isAr ? "نصيحة" : "TIP"}
          </h5>
          <p className="text-sm leading-relaxed text-[#f4f1f0]">{report.nextStepEn}</p>
          <p className="dh-ar text-xs leading-relaxed text-[#a8a2a3]" dir="rtl">
            {report.nextStepAr}
          </p>
        </div>
      </div>
    </div>
  );
}
