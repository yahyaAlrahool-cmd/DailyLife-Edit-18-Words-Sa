import { useEffect, useState } from "react";
import { RotateCcw } from "lucide-react";
import { VOCAB_LEVEL_CATALOG, type LevelProgressStats } from "@/lib/simple/vocab-stage/engine";
import type { MotionSetting } from "@/lib/simple/schemas";
import type {
  OxfordVocabularyEntry,
  VocabStageReport,
  VocabStageRunState,
} from "@/lib/simple/vocab-stage/schemas";
import type { UiLang } from "@/content/simple/ui-strings";

interface VocabLevelProgressProps {
  stats: LevelProgressStats;
  activeRun: VocabStageRunState | null;
  nextWordsPreview?: readonly OxfordVocabularyEntry[];
  lastReport?: VocabStageReport | null;
  lang: UiLang;
  motion: MotionSetting;
  onBackToLevels: () => void;
  onStartLearning: () => void;
  onResumeSession?: () => void;
  onViewLastReport?: (report: VocabStageReport) => void;
  onRecheckWords: () => void;
}

export function VocabLevelProgress({
  stats,
  activeRun,
  nextWordsPreview = [],
  lastReport = null,
  lang,
  motion,
  onBackToLevels,
  onStartLearning,
  onResumeSession,
  onViewLastReport,
  onRecheckWords,
}: VocabLevelProgressProps) {
  const isAr = lang === "ar";
  const levelInfo = VOCAB_LEVEL_CATALOG.find((l) => l.cefr === stats.cefr);
  const levelName = levelInfo ? (isAr ? levelInfo.labelAr : levelInfo.labelEn) : "Beginner";

  const [displayPct, setDisplayPct] = useState(motion === "reduce" ? stats.pct : 0);

  useEffect(() => {
    if (motion === "reduce" || typeof window === "undefined") {
      setDisplayPct(stats.pct);
      return;
    }
    const target = stats.pct;
    const duration = 650;
    const start = performance.now();
    let rafId = 0;

    const tick = (now: number) => {
      const t = Math.min(1, (now - start) / duration);
      const eased = 1 - Math.pow(1 - t, 3);
      setDisplayPct(Math.round(target * eased));
      if (t < 1) {
        rafId = window.requestAnimationFrame(tick);
      }
    };

    rafId = window.requestAnimationFrame(tick);
    return () => window.cancelAnimationFrame(rafId);
  }, [stats.pct, motion]);

  const knownWidthPct = stats.total > 0 ? (stats.knownCount / stats.total) * 100 : 0;
  const learnedWidthPct = stats.total > 0 ? (stats.learnedCount / stats.total) * 100 : 0;
  const hasMatchingRun = Boolean(
    activeRun && activeRun.cefr === stats.cefr && !activeRun.completedAt,
  );

  return (
    <div className="dh-fade-up mx-auto w-full max-w-4xl space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <button
          type="button"
          onClick={onBackToLevels}
          className="dh-simple-btn dh-simple-btn-surface min-h-[40px] rounded-[12px] px-4 text-sm"
        >
          <span>‹ {isAr ? "الكلمات" : "Words"}</span>
        </button>

        <button
          type="button"
          onClick={onRecheckWords}
          className="inline-flex min-h-[36px] items-center gap-1.5 rounded-[10px] border border-[#2b2728] bg-[#1b1819] px-3 text-xs font-semibold text-[#a8a2a3] transition-colors hover:border-[#3a3537] hover:text-[#f4f1f0]"
        >
          <RotateCcw className="size-3.5" aria-hidden="true" />
          <span>{isAr ? "إعادة فحص الكلمات" : "Re-check words"}</span>
        </button>
      </div>

      <div dir={isAr ? "rtl" : "ltr"}>
        <h1
          className={`text-2xl font-extrabold tracking-tight text-[#f4f1f0] sm:text-3xl ${isAr ? "dh-ar" : ""}`}
        >
          {stats.cefr} — {levelName}
        </h1>

        <div className="mt-4 flex items-baseline gap-3">
          <span className="dh-simple-tabular text-5xl font-extrabold leading-none tracking-tight text-[#2fd37a] sm:text-7xl">
            {displayPct}%
          </span>
          <span
            className={`text-sm font-medium text-[#a8a2a3] sm:text-base ${isAr ? "dh-ar" : ""}`}
          >
            {isAr ? "مكتمل" : "complete"}
          </span>
        </div>
      </div>

      {/* Dual-segment bar with hover/focus breakdown tooltip */}
      <div className="space-y-3">
        <div
          tabIndex={0}
          role="progressbar"
          aria-valuenow={stats.pct}
          aria-valuemin={0}
          aria-valuemax={100}
          aria-label={`Level progress: ${stats.pct}% complete. Known ${stats.knownCount}, Learned ${stats.learnedCount}, Remaining ${stats.remainingCount}.`}
          className="group relative cursor-pointer focus:outline-none"
        >
          <div className="pointer-events-none absolute bottom-full left-1/2 mb-2.5 -translate-x-1/2 translate-y-1 whitespace-nowrap rounded-[12px] border border-[#1f3a2d] bg-[#1b1819] px-3.5 py-1.5 text-xs font-semibold text-[#f4f1f0] opacity-0 transition-[transform,opacity] duration-150 group-hover:translate-y-0 group-hover:opacity-100 group-focus:translate-y-0 group-focus:opacity-100">
            {isAr
              ? `معروفة ${stats.knownCount} · متعلمة هنا ${stats.learnedCount} · متبقية ${stats.remainingCount}`
              : `Known ${stats.knownCount} · Learned ${stats.learnedCount} · Remaining ${stats.remainingCount}`}
          </div>

          <div className="flex h-4 w-full overflow-hidden rounded-full bg-[#2b2728] transition-[height] duration-200 group-hover:h-[20px] group-focus:h-[20px]">
            {knownWidthPct > 0 && (
              <div
                className="h-full bg-[#1f6b45] transition-[width] duration-500"
                style={{ width: `${knownWidthPct}%` }}
              />
            )}
            {learnedWidthPct > 0 && (
              <div
                className="h-full bg-[#2fd37a] transition-[width] duration-500"
                style={{ width: `${learnedWidthPct}%` }}
              />
            )}
          </div>
        </div>

        <div className="flex flex-wrap items-center gap-5 text-xs font-semibold text-[#a8a2a3]">
          <span className="inline-flex items-center gap-2">
            <span className="size-2 rounded-full bg-[#1f6b45]" aria-hidden="true" />
            <span>
              {isAr ? `معروفة مسبقاً (${stats.knownCount})` : `Already known (${stats.knownCount})`}
            </span>
          </span>
          <span className="inline-flex items-center gap-2">
            <span className="size-2 rounded-full bg-[#2fd37a]" aria-hidden="true" />
            <span>
              {isAr
                ? `تعلّمتها هنا (${stats.learnedCount})`
                : `Learned here (${stats.learnedCount})`}
            </span>
          </span>
        </div>
      </div>

      {/* 3 side-by-side stat cards across mobile and desktop */}
      <div className="grid grid-cols-3 gap-2.5 sm:gap-3.5">
        <div className="dh-simple-card rounded-[16px] border border-[#2b2728] bg-[#1b1819] p-4 sm:p-5">
          <p className="dh-simple-tabular text-2xl font-extrabold text-[#f4f1f0] sm:text-3xl">
            {stats.total}
          </p>
          <p className={`mt-1 text-xs font-semibold text-[#a8a2a3] ${isAr ? "dh-ar" : ""}`}>
            {isAr ? "إجمالي الكلمات" : "Total words"}
          </p>
        </div>

        <div className="dh-simple-card rounded-[16px] border border-[#2b2728] bg-[#1b1819] p-4 sm:p-5">
          <p className="dh-simple-tabular text-2xl font-extrabold text-[#f4f1f0] sm:text-3xl">
            {stats.passedCount}
          </p>
          <p className={`mt-1 text-xs font-semibold text-[#a8a2a3] ${isAr ? "dh-ar" : ""}`}>
            {isAr ? "تم تجاوزها" : "Passed"}
          </p>
        </div>

        <div className="dh-simple-card rounded-[16px] border border-[#2b2728] bg-[#1b1819] p-4 sm:p-5">
          <p className="dh-simple-tabular text-2xl font-extrabold text-[#f4f1f0] sm:text-3xl">
            {stats.remainingCount}
          </p>
          <p className={`mt-1 text-xs font-semibold text-[#a8a2a3] ${isAr ? "dh-ar" : ""}`}>
            {isAr ? "المتبقي" : "Remaining"}
          </p>
        </div>
      </div>

      {/* Next words preview + Primary Action */}
      <div className="space-y-3 pt-1">
        {nextWordsPreview.length > 0 && (
          <div className="flex flex-wrap items-center justify-between gap-2 text-xs text-[#9a9496]">
            <p className="min-w-0 truncate">
              <span className="font-semibold text-[#cfcaca]">
                {stats.remainingCount > 0
                  ? isAr
                    ? "الكلمات القادمة:"
                    : "Next up:"
                  : isAr
                    ? "كلمات المراجعة:"
                    : "Revision:"}
              </span>{" "}
              {nextWordsPreview
                .slice(0, 6)
                .map((e) => e.word)
                .join(" · ")}
              {nextWordsPreview.length > 6 ? " …" : ""}
            </p>
            {lastReport && onViewLastReport && (
              <button
                type="button"
                onClick={() => onViewLastReport(lastReport)}
                className="shrink-0 font-semibold text-[#2fd37a] hover:underline"
              >
                {isAr ? "آخر تقرير" : "Last report"}
              </button>
            )}
          </div>
        )}

        {hasMatchingRun && onResumeSession ? (
          <div className="grid gap-2.5 sm:grid-cols-2">
            <button
              type="button"
              onClick={onResumeSession}
              className="dh-simple-btn dh-simple-btn-primary h-[52px] w-full rounded-[14px] text-base font-bold"
            >
              {isAr ? "استئناف الجلسة الحالية" : "Resume Session"}
            </button>
            <button
              type="button"
              onClick={onStartLearning}
              className="dh-simple-btn dh-simple-btn-surface h-[52px] w-full rounded-[14px] text-base font-semibold"
            >
              {stats.remainingCount > 0
                ? isAr
                  ? "بدء جلسة جديدة"
                  : "Start New Session"
                : isAr
                  ? "بدء المراجعة"
                  : "Start Practice"}
            </button>
          </div>
        ) : (
          <button
            type="button"
            onClick={onStartLearning}
            className="dh-simple-btn dh-simple-btn-primary h-[52px] w-full rounded-[14px] text-base font-bold"
          >
            {stats.remainingCount > 0
              ? isAr
                ? "ابدأ التعلم"
                : "Start Learning"
              : isAr
                ? "ابدأ المراجعة"
                : "Start Practice"}
          </button>
        )}
      </div>
    </div>
  );
}
