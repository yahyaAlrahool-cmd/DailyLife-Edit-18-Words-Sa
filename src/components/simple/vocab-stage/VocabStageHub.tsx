import { useMemo, useState } from "react";
import {
  ArrowRight,
  BookOpen,
  CheckCircle2,
  FileText,
  Mic,
  PenTool,
  Play,
  RotateCcw,
  Sparkles,
  Volume2,
} from "lucide-react";
import {
  CURRICULUM_LEVELS_META,
  OXFORD_A1_FIRST_50,
  VOCAB_GROUP_SIZES,
  getOxfordA1EntriesByIds,
} from "@/content/simple/vocab/oxford-a1-first-50";
import {
  getNextSequentialAssignment,
  getRevisionAssignment,
  type GroupAssignmentPlan,
} from "@/lib/simple/vocab-stage/engine";
import type {
  OxfordVocabularyEntry,
  VocabGroupSize,
  VocabStageReport,
  VocabStageStoreSlice,
} from "@/lib/simple/vocab-stage/schemas";
import type { UiLang } from "@/content/simple/ui-strings";
import { audioManager } from "@/lib/simple/audio/audio-manager";

interface VocabStageHubProps {
  vocabStage: VocabStageStoreSlice;
  lang: UiLang;
  audioSpeed: 0.75 | 1 | 1.25;
  onSelectGroupSize: (size: VocabGroupSize) => void;
  onStartPlan: (plan: GroupAssignmentPlan) => void;
  onResumeActiveRun: () => void;
  onDiscardActiveRun: () => void;
  onOpenReport: (report: VocabStageReport) => void;
  onResetCurriculumProgress: () => void;
}

const REVISION_RANGES: Array<{ label: string; start: number; count: VocabGroupSize }> = [
  { label: "1–10", start: 1, count: 10 },
  { label: "11–20", start: 11, count: 10 },
  { label: "21–30", start: 21, count: 10 },
  { label: "31–40", start: 31, count: 10 },
  { label: "41–50", start: 41, count: 10 },
  { label: "All 1–50", start: 1, count: 50 },
];

export function VocabStageHub({
  vocabStage,
  lang,
  audioSpeed,
  onSelectGroupSize,
  onStartPlan,
  onResumeActiveRun,
  onDiscardActiveRun,
  onOpenReport,
  onResetCurriculumProgress,
}: VocabStageHubProps) {
  const isAr = lang === "ar";
  const [previewEntry, setPreviewEntry] = useState<OxfordVocabularyEntry | null>(null);
  const completedCount = vocabStage.completedEntryIds.length;
  const totalA1 = OXFORD_A1_FIRST_50.length;
  const progressPct = Math.round((completedCount / totalA1) * 100);

  const nextPlan = useMemo(
    () => getNextSequentialAssignment(vocabStage, vocabStage.selectedGroupSize),
    [vocabStage],
  );

  const activeRunEntries = useMemo(
    () => (vocabStage.activeRun ? getOxfordA1EntriesByIds(vocabStage.activeRun.entryIds) : []),
    [vocabStage.activeRun],
  );

  const stepLabel = (step: string) => {
    const map: Record<string, { en: string; ar: string }> = {
      words: { en: "Word Learning", ar: "تعلم الكلمات" },
      reading: { en: "Reading", ar: "القراءة" },
      writing_a: { en: "Writing A (Text)", ar: "الكتابة أ (النص)" },
      writing_b: { en: "Writing B (Vocabulary)", ar: "الكتابة ب (المفردات)" },
      speaking: { en: "Speaking", ar: "التحدث" },
      pick_words: { en: "Pick Words", ar: "اختيار الكلمات" },
      assessment: { en: "Final Assessment", ar: "التقييم النهائي" },
      report: { en: "Final Report", ar: "التقرير النهائي" },
    };
    const item = map[step] ?? { en: step, ar: step };
    return isAr ? item.ar : item.en;
  };

  return (
    <div className="space-y-6">
      {/* Level progression bar (A1 active, A2-B2 structured) */}
      <section aria-label="Oxford CEFR Levels" className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
        {CURRICULUM_LEVELS_META.map((lvl) => (
          <div
            key={lvl.cefr}
            className={`dh-simple-card flex flex-col justify-between gap-2 p-4 ${
              lvl.active
                ? "border-[#2fd37a]/70 bg-[#171e1a]"
                : "border-[#2b2728] bg-[#141112] opacity-70"
            }`}
          >
            <div className="flex items-center justify-between gap-2">
              <span
                className={`rounded-full px-2.5 py-0.5 text-xs font-extrabold ${
                  lvl.active
                    ? "bg-[#2fd37a] text-[#072213]"
                    : "border border-[#2b2728] bg-[#1b1819] text-[#a8a2a3]"
                }`}
              >
                {lvl.cefr}
              </span>
              <span className="text-[11px] font-semibold text-[#a8a2a3]">
                {lvl.active
                  ? `${completedCount}/${lvl.totalEntriesReady} ${isAr ? "مكتمل" : "done"}`
                  : isAr
                    ? "قريباً"
                    : "Upcoming"}
              </span>
            </div>
            <p
              dir={isAr ? "rtl" : "ltr"}
              className={`text-sm font-extrabold text-[#f4f1f0] ${isAr ? "dh-ar" : ""}`}
            >
              {isAr ? lvl.titleAr : lvl.titleEn}
            </p>
            <p
              dir={isAr ? "rtl" : "ltr"}
              className={`text-xs leading-relaxed text-[#a8a2a3] ${isAr ? "dh-ar" : ""}`}
            >
              {isAr ? lvl.descriptionAr : lvl.descriptionEn}
            </p>
            {lvl.active && (
              <div className="mt-1 h-1.5 w-full overflow-hidden rounded-full bg-[#0f0d0e]">
                <div
                  className="h-full rounded-full bg-[#2fd37a] transition-[width] duration-300"
                  style={{ width: `${Math.max(4, progressPct)}%` }}
                />
              </div>
            )}
          </div>
        ))}
      </section>

      {/* Active In-Progress Session Banner */}
      {vocabStage.activeRun && (
        <section className="dh-simple-card flex flex-wrap items-center justify-between gap-4 border-[#2fd37a]/60 bg-[#131d17] p-5">
          <div className="space-y-1" dir={isAr ? "rtl" : "ltr"}>
            <div className="flex flex-wrap items-center gap-2">
              <span className="rounded-full bg-[#2fd37a]/20 px-2.5 py-0.5 text-xs font-extrabold text-[#2fd37a]">
                {isAr ? "جلسة محفوظة" : "In Progress"}
              </span>
              <span className="text-xs font-semibold text-[#a8a2a3]">
                {vocabStage.activeRun.cefr} ·{" "}
                {isAr
                  ? `الكلمات ${vocabStage.activeRun.startOrder}–${vocabStage.activeRun.endOrder}`
                  : `Words ${vocabStage.activeRun.startOrder}–${vocabStage.activeRun.endOrder}`}{" "}
                ({activeRunEntries.length})
              </span>
            </div>
            <p className={`text-lg font-extrabold text-[#f4f1f0] ${isAr ? "dh-ar" : ""}`}>
              {isAr
                ? `متابعة المرحلة: ${stepLabel(vocabStage.activeRun.currentStep)}`
                : `Resume at: ${stepLabel(vocabStage.activeRun.currentStep)}`}
            </p>
            <p className={`text-xs text-[#a8a2a3] ${isAr ? "dh-ar" : ""}`}>
              {isAr
                ? "تم حفظ تقدمك في الكلمات والقراءة والكتابة والتحدث تلقائياً."
                : "Your words, reading, writing drafts, and speaking progress are saved automatically."}
            </p>
          </div>
          <div className="flex flex-wrap items-center gap-2.5">
            <button
              type="button"
              onClick={onResumeActiveRun}
              className="dh-simple-btn dh-simple-btn-primary px-5 text-sm"
            >
              <Play className="size-4" aria-hidden="true" />
              <span>{isAr ? "متابعة الجلسة" : "Resume Stage"}</span>
            </button>
            <button
              type="button"
              onClick={onDiscardActiveRun}
              className="dh-simple-btn dh-simple-btn-surface px-4 text-xs text-[#a8a2a3]"
            >
              {isAr ? "بدء مجموعة جديدة" : "Start Fresh"}
            </button>
          </div>
        </section>
      )}

      {/* Step 1: Word Count Selection & Next Sequential Group */}
      <section className="dh-simple-card space-y-5 p-6">
        <div className="flex flex-wrap items-start justify-between gap-4">
          <div className="space-y-1.5" dir={isAr ? "rtl" : "ltr"}>
            <div className="inline-flex items-center gap-2 text-xs font-extrabold uppercase tracking-wider text-[#2fd37a]">
              <Sparkles className="size-3.5" aria-hidden="true" />
              <span>
                {isAr
                  ? "الخطوة 1 · اختر عدد الكلمات للمجموعة"
                  : "Step 1 · Select Your Word Group Size"}
              </span>
            </div>
            <h2 className={`text-2xl font-extrabold text-[#f4f1f0] ${isAr ? "dh-ar" : ""}`}>
              {nextPlan.allA1Completed
                ? isAr
                  ? "أتممت جميع الـ 50 كلمة! اختر مجموعة للمراجعة"
                  : "All 50 A1 Starter Words Completed! Pick a Revision Set"
                : isAr
                  ? `المجموعة التالية: الكلمات ${nextPlan.startOrder} إلى ${nextPlan.endOrder}`
                  : `Next Assigned Group: Words ${nextPlan.startOrder}–${nextPlan.endOrder}`}
            </h2>
            <p className={`text-sm text-[#a8a2a3] ${isAr ? "dh-ar" : ""}`}>
              {isAr
                ? "النظام يتقدم تلقائياً بالترتيب دون تكرار الكلمات المكتملة: تعلم الكلمات ← قراءة مترابطة ← كتابة أ ← كتابة ب ← قراءة بالميكروفون ← تقرير نهائي."
                : "Sequential progression never repeats completed words: Individual Words → Connected Reading → Writing A → Writing B → Microphone Speaking → Final Report."}
            </p>
          </div>

          <button
            type="button"
            onClick={() => onStartPlan(nextPlan)}
            className="dh-simple-btn dh-simple-btn-primary px-6 text-sm"
          >
            <span>
              {isAr
                ? `ابدأ ${nextPlan.entries.length} كلمات`
                : `Start ${nextPlan.entries.length} Words`}
            </span>
            <ArrowRight className="size-4" aria-hidden="true" />
          </button>
        </div>

        {/* Count Selector Pills: 10, 20, 30, 40, 50 */}
        <div className="grid grid-cols-2 gap-2.5 sm:grid-cols-5">
          {VOCAB_GROUP_SIZES.map((size) => {
            const active = vocabStage.selectedGroupSize === size;
            const previewPlan = getNextSequentialAssignment(vocabStage, size);
            return (
              <button
                key={size}
                type="button"
                data-active={active}
                aria-pressed={active}
                onClick={() => onSelectGroupSize(size)}
                className={`flex flex-col items-start gap-1 rounded-[14px] border p-3.5 text-left transition-colors ${
                  active
                    ? "border-[#2fd37a] bg-[#2fd37a]/15 text-[#f4f1f0]"
                    : "border-[#2b2728] bg-[#141112] text-[#a8a2a3] hover:border-[#5d5658] hover:text-[#f4f1f0]"
                }`}
              >
                <span className="text-xl font-extrabold text-[#f4f1f0]">{size} Words</span>
                <span className="text-xs font-semibold text-[#2fd37a]">
                  {previewPlan.allA1Completed
                    ? `Revise 1–${size}`
                    : `Assigns #${previewPlan.startOrder}–#${previewPlan.endOrder}`}
                </span>
              </button>
            );
          })}
        </div>

        {/* Exact Word List Preview for selected group */}
        <div className="space-y-2.5 border-t border-[#2b2728] pt-4">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <p className="text-xs font-bold uppercase tracking-wider text-[#a8a2a3]">
              Assigned Oxford A1 Words ({nextPlan.entries.length}) — click any word to preview
            </p>
            <span className="text-xs text-[#a8a2a3]">
              Cursor: #{vocabStage.nextCursorOrder} of {totalA1}
            </span>
          </div>

          <div className="flex flex-wrap gap-2">
            {nextPlan.entries.map((entry) => {
              const isSelected = previewEntry?.id === entry.id;
              return (
                <button
                  key={entry.id}
                  type="button"
                  onClick={() => {
                    audioManager.speakText(entry.word, audioSpeed);
                    setPreviewEntry(isSelected ? null : entry);
                  }}
                  className={`inline-flex items-center gap-1.5 rounded-full border px-3 py-1.5 text-xs font-bold transition-colors ${
                    isSelected
                      ? "border-[#2fd37a] bg-[#2fd37a] text-[#072213]"
                      : "border-[#2b2728] bg-[#0f0d0e] text-[#f4f1f0] hover:border-[#2fd37a]/60"
                  }`}
                >
                  <span className={isSelected ? "text-[#072213]" : "text-[#5d5658]"}>
                    {entry.order}.
                  </span>
                  <span>{entry.word}</span>
                </button>
              );
            })}
          </div>

          {previewEntry && (
            <div className="rounded-[14px] border border-[#2b2728] bg-[#141112] p-4">
              <div className="flex flex-wrap items-center justify-between gap-3">
                <div>
                  <div className="flex flex-wrap items-center gap-2">
                    <span className="text-lg font-extrabold text-[#f4f1f0]">
                      {previewEntry.word}
                    </span>
                    <span className="text-xs font-semibold text-[#2fd37a]">{previewEntry.ipa}</span>
                    <span className="rounded-full border border-[#2b2728] px-2 py-0.5 text-[11px] text-[#a8a2a3]">
                      {previewEntry.partOfSpeech}
                    </span>
                  </div>
                  <p className="dh-ar mt-1 text-base font-bold text-[#f4f1f0]" dir="rtl">
                    {previewEntry.arabicTranslation}
                  </p>
                  <p className="mt-1 text-xs text-[#a8a2a3]">{previewEntry.definitionEn}</p>
                </div>
                <button
                  type="button"
                  onClick={() => audioManager.speakText(previewEntry.word, audioSpeed)}
                  className="dh-simple-btn dh-simple-btn-surface min-h-[38px] px-3.5 text-xs"
                >
                  <Volume2 className="size-3.5 text-[#2fd37a]" aria-hidden="true" />
                  <span>Listen</span>
                </button>
              </div>
            </div>
          )}
        </div>
      </section>

      {/* Connected 6-Step Workflow Overview */}
      <section className="grid gap-3 sm:grid-cols-2 lg:grid-cols-5">
        {[
          {
            icon: BookOpen,
            step: "1. Words",
            title: "Word Mastery",
            desc: "IPA, Arabic notes, Listen, Say it, Type, 2–4 collocations & 5 examples",
          },
          {
            icon: FileText,
            step: "2. Reading",
            title: "100% Passage",
            desc: "Connected A1 story using every word in your group + inline glossary",
          },
          {
            icon: PenTool,
            step: "3. Writing A",
            title: "Text Writing",
            desc: "Comprehension & reconstruction strictly tied to the Reading passage",
          },
          {
            icon: PenTool,
            step: "4. Writing B",
            title: "Vocab Writing",
            desc: "Collocations & original sentence writing using your new vocabulary",
          },
          {
            icon: Mic,
            step: "5. Speaking",
            title: "Read Aloud & Report",
            desc: "Record the Reading text, view 8-dimension analysis & bilingual report",
          },
        ].map((card) => (
          <div key={card.step} className="dh-simple-card flex flex-col gap-1.5 p-4">
            <div className="flex items-center gap-2 text-xs font-extrabold text-[#2fd37a]">
              <card.icon className="size-3.5" aria-hidden="true" />
              <span>{card.step}</span>
            </div>
            <p className="text-sm font-extrabold text-[#f4f1f0]">{card.title}</p>
            <p className="text-xs leading-relaxed text-[#a8a2a3]">{card.desc}</p>
          </div>
        ))}
      </section>

      {/* Revision & Completed Reports */}
      <section className="grid gap-4 lg:grid-cols-2">
        <div className="dh-simple-card space-y-3 p-5">
          <div className="flex items-center justify-between gap-2">
            <div>
              <h3 className="text-base font-extrabold text-[#f4f1f0]">
                {isAr ? "المراجعة السريعة حسب المجموعة" : "Revision Mode by Block"}
              </h3>
              <p className="text-xs text-[#a8a2a3]">
                {isAr
                  ? "أعد دراسة أي مجموعة مع الاحتفاظ بتقدمك الأساسي."
                  : "Re-practice any A1 block at any time without resetting your sequential cursor."}
              </p>
            </div>
            {completedCount > 0 && (
              <button
                type="button"
                onClick={onResetCurriculumProgress}
                className="inline-flex items-center gap-1 rounded-full border border-[#2b2728] px-3 py-1 text-[11px] font-semibold text-[#a8a2a3] hover:text-[#f4f1f0]"
              >
                <RotateCcw className="size-3" aria-hidden="true" />
                <span>Reset A1</span>
              </button>
            )}
          </div>
          <div className="flex flex-wrap gap-2">
            {REVISION_RANGES.map((blk) => (
              <button
                key={blk.label}
                type="button"
                onClick={() => onStartPlan(getRevisionAssignment(blk.start, blk.count))}
                className="dh-simple-pill min-h-[36px] px-3.5 text-xs hover:border-[#2fd37a]"
              >
                {blk.label}
              </button>
            ))}
          </div>
        </div>

        <div className="dh-simple-card space-y-3 p-5">
          <h3 className="text-base font-extrabold text-[#f4f1f0]">
            {isAr ? "تقارير التعلم المكتملة" : "Completed Stage Reports"} (
            {vocabStage.reports.length})
          </h3>
          {vocabStage.reports.length === 0 ? (
            <p className="text-xs text-[#a8a2a3]">
              {isAr
                ? "ستظهر هنا تقاريرك النهائية بعد إكمال أول مجموعة كلمات."
                : "Your Final Learning Reports will appear here once you complete your first group."}
            </p>
          ) : (
            <div className="space-y-2">
              {vocabStage.reports.slice(0, 4).map((rep) => (
                <button
                  key={rep.reportId}
                  type="button"
                  onClick={() => onOpenReport(rep)}
                  className="flex w-full items-center justify-between gap-3 rounded-[12px] border border-[#2b2728] bg-[#141112] p-3 text-left hover:border-[#2fd37a]/60"
                >
                  <div className="flex items-center gap-2.5">
                    <CheckCircle2 className="size-4 text-[#2fd37a]" aria-hidden="true" />
                    <div>
                      <p className="text-sm font-bold text-[#f4f1f0]">
                        {rep.cefr} Words {rep.startOrder}–{rep.endOrder} ({rep.wordCount})
                      </p>
                      <p className="text-[11px] text-[#a8a2a3]">
                        Writing A: {rep.writingAScorePct}% · Writing B: {rep.writingBScorePct}% ·{" "}
                        {rep.speakingScorePct !== null
                          ? `Speaking: ${rep.speakingScorePct}%`
                          : "Speaking: Uncertain"}
                      </p>
                    </div>
                  </div>
                  <span className="text-xs font-bold text-[#2fd37a]">Open</span>
                </button>
              ))}
            </div>
          )}
        </div>
      </section>

      {/* Honest persistence & acoustic notice */}
      <p className="text-xs text-[#5d5658]">
        Local Progress Mode: Vocabulary progress, cached readings, writing evaluations, and audio
        recordings are persisted locally in your browser (localStorage & IndexedDB). Server-side
        database sync and acoustic AI speech scoring require external cloud credentials not
        configured in this environment.
      </p>
    </div>
  );
}
