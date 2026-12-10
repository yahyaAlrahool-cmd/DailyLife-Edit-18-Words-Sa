import {
  useCallback,
  useEffect,
  useLayoutEffect,
  useMemo,
  useRef,
  useState,
  type AnimationEvent,
  type ReactNode,
} from "react";
import {
  POS_COMPLETE_INDEX,
  POS_INTENSIVE_START,
  POS_INTENSIVE_TITLES,
  POS_MASTERY_FIRST_Q_INDEX,
  POS_MASTERY_INTRO_INDEX,
  POS_PAGES,
  POS_RESULTS_INDEX,
  POS_SECTIONS,
  POS_SECTION_START,
  POS_STAGE_SUBTITLES,
  POS_TOTAL_PAGES,
  POS_UI_STRINGS,
  POS_WORD_CLASSES,
  getPosQuestionForPage,
  isPosPracticeQuestion,
  type PosPageDescriptor,
  type PosQuestionTuple,
} from "@/content/simple/grammar/rule-01-parts-of-speech-full";
import type { UiLang } from "@/content/simple/ui-strings";
import { useEffectiveReducedMotion } from "@/lib/simple/motion";
import type { GrammarRuleLessonProgress } from "@/lib/simple/schemas";
import { flushSimpleStoreNow, readSnapshotSync } from "@/lib/simple/store/local";
import { useSimpleStore } from "@/lib/simple/store/useSimpleStore";
import {
  SessionWorkspaceProvider,
  useRegisterSessionFooter,
  type SessionFooterState,
} from "@/components/simple/SessionWorkspaceContext";
import { StageRoot } from "@/components/simple/stage/StageRoot";
import { StageHeader } from "@/components/simple/stage/StageHeader";
import { StageBody } from "@/components/simple/stage/StageBody";
import { StageFooter } from "@/components/simple/stage/StageFooter";

export interface GrammarRule1PartsOfSpeechProps {
  variant?: "standalone" | "embedded" | undefined;
  sessionPaused?: boolean | undefined;
  resetNonce?: number | undefined;
  onBackStep?: (() => void) | undefined;
  onCompleteStep?: ((accuracyPct?: number) => void) | undefined;
  onProgressReport?: ((itemIndex: number, itemTotal: number) => void) | undefined;
  onExit?: (() => void) | undefined;
  onNextRule?: (() => void) | undefined;
}

interface TransitionLayerState {
  fromIndex: number;
  fromAnswers: Record<string, number>;
  fromHighestPage: number;
  dir: 1 | -1;
  nonce: number;
}

const useIsomorphicLayoutEffect = typeof window !== "undefined" ? useLayoutEffect : useEffect;

function clampPageIndex(index: number): number {
  return Math.max(0, Math.min(POS_COMPLETE_INDEX, index));
}

function getCorrectOptionIndex(pageIndex: number): number | null {
  const q = getPosQuestionForPage(pageIndex);
  return q ? q[3] : null;
}

function areAllMasteryQuestionsAnswered(answers: Record<string, number>): boolean {
  for (let k = 0; k < 18; k += 1) {
    if (answers[String(POS_MASTERY_FIRST_Q_INDEX + k)] === undefined) {
      return false;
    }
  }
  return true;
}

function computeMasteryResults(answers: Record<string, number>): {
  byClass: number[];
  totalCorrect: number;
} {
  const byClass = Array.from({ length: 9 }, () => 0);
  POS_PAGES.forEach((page, idx) => {
    if (page.t !== "mq") return;
    const correctIdx = getCorrectOptionIndex(idx);
    if (correctIdx !== null && answers[String(idx)] === correctIdx) {
      byClass[page.s] = (byClass[page.s] ?? 0) + 1;
    }
  });
  const totalCorrect = byClass.reduce((acc, v) => acc + v, 0);
  return { byClass, totalCorrect };
}

function computeSectionReviewScore(sectionIndex: number, answers: Record<string, number>): number {
  const base = POS_SECTION_START(sectionIndex);
  let score = 0;
  for (const offset of [3, 4, 5]) {
    const pageIdx = base + offset;
    const correctIdx = getCorrectOptionIndex(pageIdx);
    if (correctIdx !== null && answers[String(pageIdx)] === correctIdx) {
      score += 1;
    }
  }
  return score;
}

function getSectionChipStatus(
  sectionIndex: number,
  highestPage: number,
): "done" | "in_progress" | "idle" {
  const start = POS_SECTION_START(sectionIndex);
  if (highestPage > start + 6) return "done";
  if (highestPage >= start) return "in_progress";
  return "idle";
}

function computeHeaderTitle(pageIndex: number, lang: UiLang): string {
  const d = POS_PAGES[pageIndex] ?? POS_PAGES[0]!;
  const isAr = lang === "ar";
  const u = POS_UI_STRINGS[lang];
  if (d.t === "o" || d.t === "c") {
    return u.ov;
  }
  if (d.t === "x") {
    const activityTitle = POS_INTENSIVE_TITLES[d.n]?.[isAr ? 1 : 0] ?? "";
    return `${u.ar[2]} · ${activityTitle}`;
  }
  if (d.t === "mi" || d.t === "mq" || d.t === "rs") {
    return u.ar[3];
  }
  if (d.s !== undefined) {
    const className = POS_WORD_CLASSES[d.s]?.[isAr ? 1 : 0] ?? "";
    const sub = POS_STAGE_SUBTITLES[d.t]?.[isAr ? 1 : 0] ?? "";
    return sub ? `${className} · ${sub}` : className;
  }
  return u.ov;
}

function computePrimaryLabel(
  pageIndex: number,
  answers: Record<string, number>,
  lang: UiLang,
): string {
  const d = POS_PAGES[pageIndex] ?? POS_PAGES[0]!;
  const u = POS_UI_STRINGS[lang];
  if (d.t === "o") return u.st;
  if (d.t === "mi") return u.go;
  if (d.t === "mq" && d.k === 17) return u.fn;
  const chosen = answers[String(pageIndex)];
  const correctIdx = getCorrectOptionIndex(pageIndex);
  if (
    isPosPracticeQuestion(d) &&
    chosen !== undefined &&
    correctIdx !== null &&
    chosen !== correctIdx
  ) {
    return u.re;
  }
  if (d.t === "c") return u.nextRule;
  return u.nx;
}

function renderMarkedText(text: string): ReactNode {
  const parts = text.split(/(\*[^*]+\*)/g);
  return parts.map((part, idx) => {
    if (part.startsWith("*") && part.endsWith("*") && part.length > 2) {
      return (
        <mark key={idx} className="dh-pos-mark">
          {part.slice(1, -1)}
        </mark>
      );
    }
    return <span key={idx}>{part}</span>;
  });
}

interface PartsOfSpeechPageContentProps {
  pageIndex: number;
  answers: Record<string, number>;
  highestPage: number;
  lang: UiLang;
  animateExamples: boolean;
  disabled: boolean;
  onSelectOption: (pageIndex: number, optionIndex: number) => void;
  onJumpToPage: (targetIndex: number) => void;
}

function PartsOfSpeechPageContent({
  pageIndex,
  answers,
  highestPage,
  lang,
  animateExamples,
  disabled,
  onSelectOption,
  onJumpToPage,
}: PartsOfSpeechPageContentProps) {
  const d: PosPageDescriptor = POS_PAGES[pageIndex] ?? POS_PAGES[0]!;
  const isAr = lang === "ar";
  const u = POS_UI_STRINGS[lang];
  const section = d.s !== undefined ? POS_SECTIONS[d.s] : undefined;
  const className = d.s !== undefined ? (POS_WORD_CLASSES[d.s]?.[isAr ? 1 : 0] ?? "") : "";

  if (d.t === "o") {
    const cardTargets = [
      1,
      POS_SECTION_START(0) + 3,
      POS_INTENSIVE_START,
      POS_MASTERY_INTRO_INDEX,
    ] as const;

    return (
      <div
        data-testid="pos-page-overview"
        className="flex w-full max-w-[980px] flex-col items-center text-center"
      >
        {isAr ? (
          <>
            <h1
              dir="rtl"
              className="dh-ar text-[clamp(30px,3.6vw,50px)] font-extrabold leading-tight text-[#f3f1f2]"
            >
              {u.ov}
            </h1>
            <div dir="ltr" className="mt-[6px] text-[clamp(15px,1.4vw,18px)] text-[#9a9496]">
              Parts of Speech
            </div>
            <p
              dir="rtl"
              className="dh-ar mt-[clamp(10px,1.4vh,14px)] max-w-[980px] text-[clamp(16px,1.7vw,23px)] leading-[1.85] text-[#e4e1e2]"
            >
              {u.sub}
            </p>
          </>
        ) : (
          <h1
            dir="ltr"
            className="text-[clamp(30px,3.6vw,50px)] font-extrabold leading-tight text-[#f3f1f2]"
          >
            Parts of Speech
          </h1>
        )}

        <p
          dir={isAr ? "rtl" : "ltr"}
          className={
            isAr
              ? "dh-ar mt-[clamp(10px,1.4vh,14px)] max-w-[980px] text-[clamp(16px,1.7vw,23px)] leading-[1.85] text-[#e4e1e2]"
              : "mt-[clamp(10px,1.4vh,14px)] max-w-[980px] text-[clamp(15px,1.4vw,19px)] leading-[1.7] text-[#9a9496]"
          }
        >
          {u.in}
        </p>

        <div
          dir={isAr ? "rtl" : "ltr"}
          className="mt-[clamp(18px,4vh,38px)] flex gap-[clamp(8px,1.2vw,14px)] max-[860px]:flex-col max-[860px]:items-stretch"
        >
          {u.ar.map((cardLabel, k) => (
            <button
              key={k}
              type="button"
              disabled={disabled}
              data-testid={`pos-overview-card-${k}`}
              onClick={() => onJumpToPage(cardTargets[k]!)}
              className="flex h-[150px] w-[226px] flex-col justify-between rounded-[22px] border border-[#262224] bg-[#151315] p-[20px] text-start transition-[transform,border-color] duration-300 ease-[cubic-bezier(0.22,1,0.36,1)] hover:-translate-y-[5px] hover:border-[#1f6b45] max-[860px]:h-auto max-[860px]:w-full max-[860px]:min-w-[240px] max-[860px]:gap-[8px] max-[860px]:p-[14px]"
            >
              <div className="h-[30px] w-[30px] rounded-full bg-[#0f2a1c] text-center text-[13px] font-extrabold leading-[30px] text-[#2fd37a]">
                {k + 1}
              </div>
              <div>
                <b
                  className={`block text-[clamp(16px,1.4vw,19px)] font-bold text-[#f3f1f2] ${
                    isAr ? "dh-ar" : ""
                  }`}
                >
                  {cardLabel}
                </b>
                <small className={`text-[13px] text-[#9a9496] ${isAr ? "dh-ar" : ""}`}>
                  {u.sb[k]}
                </small>
              </div>
            </button>
          ))}
        </div>

        <div
          dir={isAr ? "rtl" : "ltr"}
          className="mt-[clamp(14px,3vh,26px)] flex max-w-[980px] flex-wrap justify-center gap-[8px]"
        >
          {POS_WORD_CLASSES.map((cls, s) => {
            const status = getSectionChipStatus(s, highestPage);
            const chipClass =
              status === "done"
                ? "border-[#1f6b45] text-[#34d880]"
                : status === "in_progress"
                  ? "border-[#3a3538] text-[#ffffff]"
                  : "border-[#262224] text-[#cfcbcc]";

            return (
              <button
                key={s}
                type="button"
                disabled={disabled}
                data-testid={`pos-class-chip-${s}`}
                data-chip-status={status}
                onClick={() => onJumpToPage(POS_SECTION_START(s))}
                className={`rounded-[14px] border bg-transparent px-[13px] py-[7px] text-[13px] transition-[border-color,transform] duration-200 hover:-translate-y-[2px] hover:border-[#1f6b45] ${chipClass} ${
                  isAr ? "dh-ar" : ""
                }`}
              >
                {cls[isAr ? 1 : 0]}
                {status === "done" ? " ✓" : ""}
              </button>
            );
          })}
        </div>
      </div>
    );
  }

  if (d.t === "d" && section) {
    return (
      <div
        data-testid={`pos-page-learn-${d.s}`}
        className="flex w-full max-w-[980px] flex-col items-center text-center"
      >
        <div className="mb-[16px] text-[13px] font-bold uppercase tracking-[0.8px] text-[#34d880]">
          {d.s + 1} / 9
        </div>
        <h1
          dir={isAr ? "rtl" : "ltr"}
          className={`text-[clamp(32px,3.6vw,50px)] font-extrabold leading-tight text-[#f3f1f2] ${
            isAr ? "dh-ar" : ""
          }`}
        >
          {className}
        </h1>
        <div
          dir="ltr"
          className="mt-[22px] max-w-[980px] text-[clamp(20px,2.2vw,30px)] font-semibold leading-[1.5] text-[#f3f1f2]"
        >
          {section[0]}
        </div>
        {isAr && (
          <p
            dir="rtl"
            className="dh-ar mt-[14px] max-w-[980px] text-[clamp(17px,1.7vw,23px)] leading-[1.9] text-[#e4e1e2]"
          >
            {section[1]}
          </p>
        )}
      </div>
    );
  }

  if (d.t === "e" && section) {
    const staggerClasses = ["dh-pos-ex-line-0", "dh-pos-ex-line-1", "dh-pos-ex-line-2"] as const;
    return (
      <div
        data-testid={`pos-page-examples-${d.s}`}
        className="flex w-full max-w-[980px] flex-col items-center text-center"
      >
        <div
          dir={isAr ? "rtl" : "ltr"}
          className={`mb-[16px] text-[13px] font-bold tracking-[0.8px] text-[#34d880] ${
            isAr ? "dh-ar" : "uppercase"
          }`}
        >
          {className}
        </div>
        <div className="flex max-w-[980px] flex-col gap-[20px]">
          {section[2].map((line, k) => (
            <div
              key={k}
              dir="ltr"
              data-testid={`pos-example-line-${k}`}
              className={`text-[clamp(24px,3.1vw,44px)] font-bold leading-[1.35] text-[#f3f1f2] ${
                animateExamples ? staggerClasses[k] : ""
              }`}
            >
              {renderMarkedText(line)}
            </div>
          ))}
        </div>
      </div>
    );
  }

  if (d.t === "m" && section) {
    const [wrongEn, rightEn, noteEn, noteAr] = section[3];
    return (
      <div
        data-testid={`pos-page-mistake-${d.s}`}
        className="flex w-full max-w-[980px] flex-col items-center text-center"
      >
        <div
          dir={isAr ? "rtl" : "ltr"}
          className={`mb-[16px] text-[13px] font-bold tracking-[0.8px] text-[#34d880] ${
            isAr ? "dh-ar" : "uppercase"
          }`}
        >
          {u.mis}
        </div>
        <span
          aria-hidden="true"
          className="mb-1 block text-[12px] font-bold leading-none text-[#ff5d5d]"
        >
          ✗
        </span>
        <div
          dir="ltr"
          className="text-[clamp(24px,2.8vw,40px)] font-bold leading-tight text-[#ff5d5d] line-through"
        >
          {wrongEn}
        </div>
        <span
          aria-hidden="true"
          className="mb-1 mt-[10px] block text-[12px] font-bold leading-none text-[#34d880]"
        >
          ✓
        </span>
        <div
          dir="ltr"
          className="text-[clamp(24px,2.8vw,40px)] font-bold leading-tight text-[#34d880]"
        >
          {rightEn}
        </div>
        <div
          dir="ltr"
          className="mt-[22px] max-w-[980px] text-[clamp(16px,1.5vw,20px)] text-[#cfcbcc]"
        >
          {noteEn}
        </div>
        {isAr && (
          <p
            dir="rtl"
            className="dh-ar mt-[14px] max-w-[980px] text-[clamp(16px,1.5vw,20px)] leading-[1.9] text-[#e4e1e2]"
          >
            {noteAr}
          </p>
        )}
      </div>
    );
  }

  if (d.t === "rv" && section) {
    const sectionScore = computeSectionReviewScore(d.s, answers);
    return (
      <div
        data-testid={`pos-page-review-${d.s}`}
        className="flex w-full max-w-[980px] flex-col items-center text-center"
      >
        <div
          dir={isAr ? "rtl" : "ltr"}
          className={`mb-[16px] text-[13px] font-bold tracking-[0.8px] text-[#34d880] ${
            isAr ? "dh-ar" : "uppercase"
          }`}
        >
          {u.rw} · {className}
        </div>
        <div
          dir="ltr"
          className="max-w-[980px] text-[clamp(20px,2.2vw,30px)] font-semibold leading-[1.5] text-[#f3f1f2]"
        >
          {section[0]}
        </div>
        <div className="mt-[24px] flex max-w-[980px] flex-col gap-[20px]">
          <div
            dir="ltr"
            className="text-[clamp(22px,2.2vw,30px)] font-bold leading-[1.35] text-[#f3f1f2]"
          >
            {renderMarkedText(section[2][0])}
          </div>
        </div>
        <div
          data-testid="pos-section-review-circle"
          className="mt-[26px] flex h-[120px] w-[120px] flex-col items-center justify-center rounded-full bg-[#1a3d2d]"
        >
          <b className="text-[34px] font-extrabold leading-none text-[#f3f1f2]">{sectionScore}/3</b>
          <span className={`mt-1 text-[14px] font-bold text-[#34d880] ${isAr ? "dh-ar" : ""}`}>
            {u.yr}
          </span>
        </div>
        {sectionScore < 3 && (
          <p
            dir={isAr ? "rtl" : "ltr"}
            data-testid="pos-section-review-hint"
            className={`mt-[12px] text-[15px] text-[#9a9496] ${isAr ? "dh-ar" : ""}`}
          >
            {u.rvb}: {className}
          </p>
        )}
      </div>
    );
  }

  if (d.t === "mi") {
    return (
      <div
        data-testid="pos-page-mastery-intro"
        className="flex w-full max-w-[980px] flex-col items-center text-center"
      >
        <h1
          dir={isAr ? "rtl" : "ltr"}
          className={`text-[clamp(28px,3vw,40px)] font-extrabold leading-tight text-[#f3f1f2] ${
            isAr ? "dh-ar" : ""
          }`}
        >
          {u.ms}
        </h1>
        <p
          dir={isAr ? "rtl" : "ltr"}
          className={
            isAr
              ? "dh-ar mt-[16px] max-w-[980px] text-[clamp(16px,1.5vw,19px)] leading-[1.9] text-[#e4e1e2]"
              : "mt-[16px] max-w-[980px] text-[clamp(16px,1.5vw,19px)] text-[#9a9496]"
          }
        >
          {u.mi}
        </p>
      </div>
    );
  }

  if (d.t === "rs") {
    const results = computeMasteryResults(answers);
    const ratio = results.totalCorrect / 18;
    const levelIndex = ratio < 0.5 ? 0 : ratio < 0.7 ? 1 : ratio < 0.9 ? 2 : 3;
    const levelLabel = u.rl[levelIndex]!;

    return (
      <div
        data-testid="pos-page-results"
        className="flex w-full max-w-[980px] flex-col items-center text-center"
      >
        <div
          data-testid="pos-results-circle"
          className="mb-[clamp(12px,2.5vh,26px)] flex h-[clamp(124px,21vh,190px)] w-[clamp(124px,21vh,190px)] flex-col items-center justify-center rounded-full bg-[#1a3d2d]"
        >
          <b className="text-[clamp(36px,4vw,52px)] font-extrabold leading-none text-[#f3f1f2]">
            {results.totalCorrect}/18
          </b>
          <span className={`mt-1 text-[14px] font-bold text-[#34d880] ${isAr ? "dh-ar" : ""}`}>
            {levelLabel}
          </span>
        </div>

        <h2
          dir={isAr ? "rtl" : "ltr"}
          className={`mb-[clamp(6px,1.2vh,12px)] text-[clamp(20px,2vw,26px)] font-bold text-[#f3f1f2] ${
            isAr ? "dh-ar" : ""
          }`}
        >
          {u.rsH}
        </h2>

        <div className="flex w-full flex-col items-center">
          {results.byClass.map((count, s) => {
            const fillWidthClass = count === 0 ? "w-0" : count === 1 ? "w-1/2" : "w-full";
            return (
              <div
                key={s}
                dir={isAr ? "rtl" : "ltr"}
                data-testid={`pos-result-row-${s}`}
                className="my-[clamp(3px,0.7vh,7px)] grid w-[640px] max-w-full grid-cols-[150px_1fr_44px_76px] items-center gap-[12px] text-[15px] max-sm:grid-cols-[105px_1fr_36px_54px]"
              >
                <span className={`text-start text-[#f3f1f2] ${isAr ? "dh-ar" : ""}`}>
                  {POS_WORD_CLASSES[s]?.[isAr ? 1 : 0]}
                </span>
                <i className="block h-[9px] overflow-hidden rounded-[5px] bg-[#231f21]">
                  <u className={`dh-pos-bar-fill block h-full bg-[#34d880] ${fillWidthClass}`} />
                </i>
                <b dir="ltr" className="text-[#f3f1f2]">
                  {count}/2
                </b>
                {count < 2 ? (
                  <button
                    type="button"
                    disabled={disabled}
                    data-testid={`pos-result-review-${s}`}
                    onClick={() => onJumpToPage(POS_SECTION_START(s))}
                    className={`cursor-pointer border-0 bg-transparent text-[12px] text-[#34d880] underline ${
                      isAr ? "dh-ar" : ""
                    }`}
                  >
                    {u.rvb}
                  </button>
                ) : (
                  <span />
                )}
              </div>
            );
          })}
        </div>
      </div>
    );
  }

  if (d.t === "c") {
    return (
      <div
        data-testid="pos-page-complete"
        className="flex w-full max-w-[980px] flex-col items-center text-center"
      >
        <div className="mb-[28px] flex h-[150px] w-[150px] items-center justify-center rounded-full bg-[#1a3d2d]">
          <i className="flex h-[116px] w-[116px] items-center justify-center rounded-full bg-[#34d880] text-[#06231a]">
            <svg
              width="64"
              height="64"
              viewBox="0 0 56 56"
              fill="none"
              stroke="currentColor"
              strokeWidth="6"
              strokeLinecap="round"
              strokeLinejoin="round"
              aria-hidden="true"
            >
              <path d="M14 29l10 10 18-22" />
            </svg>
          </i>
        </div>
        <h1
          dir={isAr ? "rtl" : "ltr"}
          className={`max-w-[980px] text-[clamp(26px,3vw,38px)] font-extrabold leading-snug text-[#f3f1f2] ${
            isAr ? "dh-ar" : ""
          }`}
        >
          {u.cm}
        </h1>
      </div>
    );
  }

  const q: PosQuestionTuple | null = getPosQuestionForPage(pageIndex);
  if (!q) return null;

  const isMastery = d.t === "mq";
  const chosen = answers[String(pageIndex)];
  const isAnswered = chosen !== undefined;
  const isCorrect = isAnswered && chosen === q[3];

  return (
    <div
      data-testid={`pos-page-question-${pageIndex}`}
      className="flex w-full max-w-[980px] flex-col items-center text-center"
    >
      {q[0] && !isMastery ? (
        <>
          <div
            dir="ltr"
            className="max-w-[980px] text-[clamp(26px,3.1vw,44px)] font-bold leading-[1.35] text-[#f3f1f2]"
          >
            {renderMarkedText(q[0])}
          </div>
          <p
            dir="ltr"
            className="mt-[20px] max-w-[980px] text-[clamp(18px,1.8vw,24px)] font-semibold text-[#f3f1f2]"
          >
            {q[1]}
          </p>
        </>
      ) : (
        <div
          dir="ltr"
          className="max-w-[980px] text-[clamp(24px,2.6vw,36px)] font-bold leading-[1.35] text-[#f3f1f2]"
        >
          {q[1]}
        </div>
      )}

      {isAr && q[6] && (
        <p
          dir="rtl"
          className="dh-ar mt-[14px] max-w-[980px] text-[clamp(17px,1.7vw,23px)] leading-[1.9] text-[#e4e1e2]"
        >
          {q[6]}
        </p>
      )}

      {q[7] && (
        <div
          dir="ltr"
          className="mt-[16px] max-w-[980px] text-[clamp(18px,1.6vw,22px)] font-semibold leading-[1.5] text-[#cfcbcc]"
        >
          {q[7]}
        </div>
      )}

      <p
        dir={isAr ? "rtl" : "ltr"}
        className={
          isAr
            ? "dh-ar mt-[10px] text-[20px] leading-[1.9] text-[#e4e1e2]"
            : "mt-[10px] text-[16px] text-[#9a9496]"
        }
      >
        {u.ins}
      </p>

      <div
        dir="ltr"
        data-testid="pos-options-row"
        className="mt-[30px] flex max-w-[980px] flex-wrap justify-center gap-[12px]"
      >
        {q[2].map((optionText, k) => {
          let optionClass =
            "border-[#262224] bg-[#151315] text-[#f3f1f2] hover:-translate-y-[3px] hover:border-[#1f6b45]";

          if (isMastery) {
            if (chosen === k) {
              optionClass = "border-[#2fd37a] bg-[#0f1d16] text-[#f3f1f2]";
            }
          } else if (isAnswered) {
            if (k === chosen) {
              optionClass = isCorrect
                ? "border-[#1f6b45] bg-[#0f2a1c] text-[#34d880]"
                : "border-[#6b2428] bg-[#2a1214] text-[#ff5d5d]";
            } else {
              optionClass = "border-[#262224] bg-[#151315] text-[#f3f1f2]";
            }
          }

          const optionLocked = !isMastery && isAnswered;

          return (
            <button
              key={k}
              type="button"
              disabled={disabled || (!isMastery && isAnswered && isCorrect)}
              aria-pressed={chosen === k}
              data-testid={`pos-option-${k}`}
              data-option-state={
                isMastery
                  ? chosen === k
                    ? "selected"
                    : "idle"
                  : !isAnswered
                    ? "idle"
                    : k === chosen
                      ? isCorrect
                        ? "correct"
                        : "wrong"
                      : "idle"
              }
              onClick={() => {
                if (disabled || optionLocked) return;
                onSelectOption(pageIndex, k);
              }}
              className={`rounded-[16px] border-[1.5px] px-[26px] py-[14px] text-[clamp(17px,1.5vw,21px)] font-bold transition-[transform,border-color,background-color] duration-200 disabled:cursor-default ${optionClass}`}
            >
              {optionText}
            </button>
          );
        })}
      </div>

      {!isMastery && isAnswered && (
        <>
          <div
            dir={isAr ? "rtl" : "ltr"}
            data-testid="pos-feedback-pill"
            data-feedback-status={isCorrect ? "ok" : "no"}
            className={`mt-[26px] rounded-[16px] border px-[26px] py-[12px] text-[clamp(17px,1.5vw,20px)] font-bold ${
              isAr ? "dh-ar" : ""
            } ${
              isCorrect
                ? "border-[#1f6b45] bg-[#0f2a1c] text-[#34d880]"
                : "border-[#6b2428] bg-[#2a1214] text-[#ff5d5d]"
            }`}
          >
            {isCorrect ? u.ok : u.no}
          </div>
          <div
            dir="ltr"
            data-testid="pos-feedback-explanation-en"
            className="mt-[12px] max-w-[980px] text-[18px] font-medium leading-[1.6] text-[#cfcbcc]"
          >
            {q[4]}
          </div>
          {isAr && (
            <div
              dir="rtl"
              data-testid="pos-feedback-explanation-ar"
              className="dh-ar mt-[6px] max-w-[980px] text-[19px] leading-[1.9] text-[#e4e1e2]"
            >
              {q[5]}
            </div>
          )}
        </>
      )}
    </div>
  );
}

interface GrammarRule1CoreProps extends GrammarRule1PartsOfSpeechProps {
  variant: "standalone" | "embedded";
  onChromeChange?: ((state: { pageIndex: number; headerTitle: string }) => void) | undefined;
  onRegisterExit?: ((fn: () => void) => void) | undefined;
}

function GrammarRule1PartsOfSpeechCore({
  variant,
  sessionPaused = false,
  resetNonce,
  onChromeChange,
  onRegisterExit,
  onBackStep,
  onCompleteStep,
  onProgressReport,
  onExit,
  onNextRule,
}: GrammarRule1CoreProps) {
  const { settings, grammar, updateGrammar } = useSimpleStore();
  const lang: UiLang = settings.uiLang;
  const reducedMotion = useEffectiveReducedMotion(settings.motion);
  const isEmbedded = variant === "embedded";

  const [currentIndex, setCurrentIndex] = useState<number>(() => {
    const completed = Boolean(grammar.ruleLessons?.["1"]?.ruleCompleted);
    if (completed) return 0;
    return clampPageIndex(grammar.partsOfSpeech?.currentPage ?? 0);
  });
  const [answers, setAnswers] = useState<Record<string, number>>(
    () => grammar.partsOfSpeech?.answers ?? {},
  );
  const [highestPage, setHighestPage] = useState<number>(() =>
    clampPageIndex(grammar.partsOfSpeech?.highestPage ?? 0),
  );
  const [masteryScore, setMasteryScore] = useState<number | null>(
    () => grammar.partsOfSpeech?.masteryScore ?? null,
  );

  const [transition, setTransition] = useState<TransitionLayerState | null>(null);
  const [animateExamplesPage, setAnimateExamplesPage] = useState<number | null>(null);

  const hasInteractedRef = useRef(false);
  const hydratedRef = useRef(false);
  const isTransitioningRef = useRef(false);
  const transitionTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);

  useIsomorphicLayoutEffect(() => {
    if (hydratedRef.current || hasInteractedRef.current) return;
    const savedPos = grammar.partsOfSpeech;
    const ruleCompleted = Boolean(grammar.ruleLessons?.["1"]?.ruleCompleted);
    if (!savedPos && !ruleCompleted) return;
    hydratedRef.current = true;
    const initialIdx = ruleCompleted ? 0 : clampPageIndex(savedPos?.currentPage ?? 0);
    setCurrentIndex(initialIdx);
    setAnswers(savedPos?.answers ?? {});
    setHighestPage(Math.max(initialIdx, clampPageIndex(savedPos?.highestPage ?? 0)));
    setMasteryScore(savedPos?.masteryScore ?? null);
  }, [grammar.partsOfSpeech, grammar.ruleLessons]);

  const clearTransitionTimer = useCallback(() => {
    if (transitionTimerRef.current !== null) {
      clearTimeout(transitionTimerRef.current);
      transitionTimerRef.current = null;
    }
  }, []);

  const finishTransition = useCallback(() => {
    clearTransitionTimer();
    isTransitioningRef.current = false;
    setTransition(null);
  }, [clearTransitionTimer]);

  // Clear transition timer on unmount
  useEffect(() => {
    return () => {
      clearTransitionTimer();
      isTransitioningRef.current = false;
    };
  }, [clearTransitionTimer]);

  // Clear examples stagger flag when language toggles so lang toggle has zero animation
  const prevLangRef = useRef(lang);
  useEffect(() => {
    if (prevLangRef.current !== lang) {
      prevLangRef.current = lang;
      setAnimateExamplesPage(null);
    }
  }, [lang]);

  const persistPosState = useCallback(
    (
      nextPage: number,
      nextAnswers: Record<string, number>,
      nextHighest: number,
      nextMasteryScore: number | null,
      opts?: { markRule1Completed?: boolean; immediate?: boolean },
    ) => {
      const latestGrammar = readSnapshotSync().grammar;
      const now = new Date().toISOString();
      const existingRule1 = latestGrammar.ruleLessons?.["1"];
      const shouldMarkCompleted = Boolean(opts?.markRule1Completed);

      const nextRuleLessons = shouldMarkCompleted
        ? {
            ...(latestGrammar.ruleLessons ?? {}),
            "1": existingRule1
              ? {
                  ...existingRule1,
                  ruleCompleted: true,
                  updatedAt: now,
                }
              : {
                  ruleId: 1,
                  currentPage: "overview" as const,
                  completedStages: [],
                  practiceCompletedIndices: [],
                  quickCheckScore: null,
                  quickCheckPassed: false,
                  ruleCompleted: true,
                  elapsedSec: 0,
                  updatedAt: now,
                },
          }
        : latestGrammar.ruleLessons;

      void updateGrammar({
        ...(nextRuleLessons !== undefined ? { ruleLessons: nextRuleLessons } : {}),
        partsOfSpeech: {
          currentPage: nextPage,
          answers: nextAnswers,
          highestPage: nextHighest,
          masteryScore: nextMasteryScore,
          updatedAt: now,
        },
      });
      if (opts?.immediate) {
        flushSimpleStoreNow();
      }
    },
    [updateGrammar],
  );

  const navigateToPage = useCallback(
    (targetIndex: number, dirOverride?: 1 | -1) => {
      if (sessionPaused || isTransitioningRef.current) return;
      const nextIndex = clampPageIndex(targetIndex);
      if (nextIndex === currentIndex) return;

      hasInteractedRef.current = true;
      const dir: 1 | -1 = dirOverride ?? (nextIndex > currentIndex ? 1 : -1);
      const nextHighest = Math.max(highestPage, nextIndex);
      let nextMasteryScore = masteryScore;
      if (POS_PAGES[nextIndex]?.t === "rs" && areAllMasteryQuestionsAnswered(answers)) {
        nextMasteryScore = computeMasteryResults(answers).totalCorrect;
      }

      clearTransitionTimer();
      isTransitioningRef.current = true;
      setTransition((prev) => ({
        fromIndex: currentIndex,
        fromAnswers: answers,
        fromHighestPage: highestPage,
        dir,
        nonce: (prev?.nonce ?? 0) + 1,
      }));
      setAnimateExamplesPage(POS_PAGES[nextIndex]?.t === "e" ? nextIndex : null);
      setCurrentIndex(nextIndex);
      setHighestPage(nextHighest);
      if (nextMasteryScore !== masteryScore) {
        setMasteryScore(nextMasteryScore);
      }

      persistPosState(nextIndex, answers, nextHighest, nextMasteryScore, { immediate: true });

      const timeoutMs = reducedMotion ? 180 : 480;
      transitionTimerRef.current = setTimeout(() => {
        finishTransition();
      }, timeoutMs);
    },
    [
      answers,
      clearTransitionTimer,
      currentIndex,
      finishTransition,
      highestPage,
      masteryScore,
      persistPosState,
      reducedMotion,
      sessionPaused,
    ],
  );

  const handleSelectOption = useCallback(
    (pageIdx: number, optionIndex: number) => {
      if (sessionPaused || isTransitioningRef.current) return;
      const pageDesc = POS_PAGES[pageIdx];
      if (!pageDesc) return;
      if (pageDesc.t !== "mq" && answers[String(pageIdx)] !== undefined) return;

      hasInteractedRef.current = true;
      const nextAnswers = { ...answers, [String(pageIdx)]: optionIndex };
      setAnswers(nextAnswers);
      setAnimateExamplesPage(null);
      persistPosState(currentIndex, nextAnswers, highestPage, masteryScore, { immediate: true });
    },
    [answers, currentIndex, highestPage, masteryScore, persistPosState, sessionPaused],
  );

  const handleTryAgain = useCallback(() => {
    if (sessionPaused || isTransitioningRef.current) return;
    if (answers[String(currentIndex)] === undefined) return;

    hasInteractedRef.current = true;
    const nextAnswers = { ...answers };
    delete nextAnswers[String(currentIndex)];
    setAnswers(nextAnswers);
    setAnimateExamplesPage(null);
    persistPosState(currentIndex, nextAnswers, highestPage, masteryScore, { immediate: true });
  }, [answers, currentIndex, highestPage, masteryScore, persistPosState, sessionPaused]);

  const handleExit = useCallback(() => {
    finishTransition();
    flushSimpleStoreNow();
    onExit?.();
  }, [finishTransition, onExit]);

  useEffect(() => {
    onRegisterExit?.(handleExit);
  }, [onRegisterExit, handleExit]);

  const initialResetNonceRef = useRef(resetNonce);
  useEffect(() => {
    if (resetNonce === undefined || resetNonce === initialResetNonceRef.current) return;
    initialResetNonceRef.current = resetNonce;
    finishTransition();
    hasInteractedRef.current = false;
    setCurrentIndex(0);
    setAnswers({});
    setHighestPage(0);
    setMasteryScore(null);
    setAnimateExamplesPage(null);
    persistPosState(0, {}, 0, null, { immediate: true });
  }, [finishTransition, persistPosState, resetNonce]);

  const headerTitle = useMemo(() => computeHeaderTitle(currentIndex, lang), [currentIndex, lang]);

  useEffect(() => {
    onChromeChange?.({ pageIndex: currentIndex, headerTitle });
  }, [onChromeChange, currentIndex, headerTitle]);

  const onProgressReportRef = useRef(onProgressReport);
  onProgressReportRef.current = onProgressReport;
  useEffect(() => {
    onProgressReportRef.current?.(currentIndex + 1, POS_TOTAL_PAGES);
  }, [currentIndex]);

  const handleIncomingAnimationEnd = useCallback(
    (e: AnimationEvent<HTMLDivElement>) => {
      if (e.target !== e.currentTarget) return;
      finishTransition();
    },
    [finishTransition],
  );

  const actionsRef = useRef({
    onBack: () => {},
    onPrimary: () => {},
  });

  actionsRef.current = {
    onBack: () => {
      if (currentIndex === 0) {
        if (isEmbedded) onBackStep?.();
        return;
      }
      navigateToPage(currentIndex - 1, -1);
    },
    onPrimary: () => {
      if (sessionPaused || isTransitioningRef.current) return;
      const d = POS_PAGES[currentIndex] ?? POS_PAGES[0]!;
      const chosen = answers[String(currentIndex)];
      const correctIdx = getCorrectOptionIndex(currentIndex);

      if (
        isPosPracticeQuestion(d) &&
        chosen !== undefined &&
        correctIdx !== null &&
        chosen !== correctIdx
      ) {
        handleTryAgain();
        return;
      }

      if (d.t === "c") {
        hasInteractedRef.current = true;
        const all18Answered = areAllMasteryQuestionsAnswered(answers);
        const computedScore = all18Answered ? computeMasteryResults(answers).totalCorrect : null;
        if (computedScore !== null) {
          setMasteryScore(computedScore);
        }
        persistPosState(
          currentIndex,
          answers,
          Math.max(highestPage, POS_COMPLETE_INDEX),
          computedScore ?? masteryScore,
          {
            markRule1Completed: all18Answered,
            immediate: true,
          },
        );
        if (isEmbedded) {
          const pct = computedScore !== null ? Math.round((computedScore / 18) * 100) : 100;
          onCompleteStep?.(pct);
        } else {
          onNextRule?.();
        }
        return;
      }

      if (currentIndex < POS_TOTAL_PAGES - 1) {
        navigateToPage(currentIndex + 1, 1);
      }
    },
  };

  const activeDesc = POS_PAGES[currentIndex] ?? POS_PAGES[0]!;
  const currentAnswer = answers[String(currentIndex)];
  const primaryDisabled =
    sessionPaused ||
    ((isPosPracticeQuestion(activeDesc) || activeDesc.t === "mq") && currentAnswer === undefined);
  const primaryLabel = computePrimaryLabel(currentIndex, answers, lang);
  const backDisabled = isEmbedded
    ? sessionPaused || (currentIndex === 0 && !onBackStep)
    : currentIndex === 0;
  const counterLabel = `${currentIndex + 1} / ${POS_TOTAL_PAGES}`;

  const footerPayload: SessionFooterState = useMemo(
    () => ({
      backLabel: "Back",
      backDisabled,
      onBack: () => actionsRef.current.onBack(),
      primaryLabel,
      primaryDisabled,
      onPrimary: () => actionsRef.current.onPrimary(),
      centerStat: counterLabel,
      centerStatNode: <span className="text-[#f3f1f2]">{counterLabel}</span>,
      hideCenterStat: false,
      hideArrowHint: true,
    }),
    [backDisabled, counterLabel, primaryDisabled, primaryLabel],
  );

  useRegisterSessionFooter(footerPayload, [footerPayload]);

  const isTransitioning = transition !== null;
  const incomingAnimClass = transition
    ? transition.dir > 0
      ? "dh-pos-in-fwd"
      : "dh-pos-in-back"
    : "";
  const outgoingAnimClass = transition
    ? transition.dir > 0
      ? "dh-pos-out-fwd"
      : "dh-pos-out-back"
    : "";

  return (
    <div
      data-testid="grammar-rule1-parts-of-speech"
      data-variant={variant}
      data-page-index={currentIndex}
      data-page-type={activeDesc.t}
      data-lang={lang}
      className="relative min-h-0 w-full flex-1 overflow-hidden bg-[#0e0d0e]"
    >
      {transition && (
        <div
          key={`out-${transition.nonce}-${transition.fromIndex}`}
          data-testid="pos-layer-outgoing"
          aria-hidden="true"
          className={`dh-pos-layer dh-pos-layer-animating ${outgoingAnimClass}`}
        >
          <PartsOfSpeechPageContent
            pageIndex={transition.fromIndex}
            answers={transition.fromAnswers}
            highestPage={transition.fromHighestPage}
            lang={lang}
            animateExamples={false}
            disabled={true}
            onSelectOption={() => {}}
            onJumpToPage={() => {}}
          />
        </div>
      )}

      <div
        key={`in-${transition?.nonce ?? 0}-${currentIndex}`}
        data-testid="pos-layer-active"
        onAnimationEnd={isTransitioning ? handleIncomingAnimationEnd : undefined}
        className={`dh-pos-layer ${isTransitioning ? `dh-pos-layer-animating ${incomingAnimClass}` : ""}`}
      >
        <PartsOfSpeechPageContent
          pageIndex={currentIndex}
          answers={answers}
          highestPage={highestPage}
          lang={lang}
          animateExamples={animateExamplesPage === currentIndex}
          disabled={sessionPaused || isTransitioning}
          onSelectOption={handleSelectOption}
          onJumpToPage={(target) => navigateToPage(target, 1)}
        />
      </div>
    </div>
  );
}

function GrammarRule1PartsOfSpeechStandalone({
  onExit,
  onNextRule,
}: Pick<GrammarRule1PartsOfSpeechProps, "onExit" | "onNextRule">) {
  const { settings, grammar, updateSettings } = useSimpleStore();
  const lang: UiLang = settings.uiLang;

  const [chrome, setChrome] = useState<{ pageIndex: number; headerTitle: string }>(() => {
    const completed = Boolean(grammar.ruleLessons?.["1"]?.ruleCompleted);
    const initialIdx = completed ? 0 : clampPageIndex(grammar.partsOfSpeech?.currentPage ?? 0);
    return {
      pageIndex: initialIdx,
      headerTitle: computeHeaderTitle(initialIdx, lang),
    };
  });
  const [footerState, setFooterState] = useState<SessionFooterState>({});
  const workspaceContextValue = useMemo(() => ({ setFooterState }), [setFooterState]);
  const exitActionRef = useRef<(() => void) | null>(null);

  const handleToggleLanguage = useCallback(
    (nextLang: UiLang) => {
      if (nextLang === lang) return;
      void updateSettings({ uiLang: nextLang });
      flushSimpleStoreNow();
    },
    [lang, updateSettings],
  );

  return (
    <SessionWorkspaceProvider value={workspaceContextValue}>
      <StageRoot
        motion={settings.motion}
        stepKey={`grammar-rule-1-pos-${chrome.pageIndex}`}
        className="!bg-[#0e0d0e]"
      >
        <StageHeader
          progressFraction={(chrome.pageIndex + 1) / POS_TOTAL_PAGES}
          clampProgress={false}
          progressDurationMs={700}
          stepBadge="Grammar 1 of 17"
          stepTitle={chrome.headerTitle}
          uiLang={lang}
          headerLtr
          hideControlIcons
          langToggle={{
            lang,
            onChange: handleToggleLanguage,
          }}
          onExit={() => (exitActionRef.current ? exitActionRef.current() : onExit?.())}
          exitLabel="Exit"
        />

        <StageBody className="!py-0">
          <GrammarRule1PartsOfSpeechCore
            variant="standalone"
            onChromeChange={setChrome}
            onRegisterExit={(fn) => {
              exitActionRef.current = fn;
            }}
            onExit={onExit}
            onNextRule={onNextRule}
          />
        </StageBody>

        <StageFooter footerState={footerState} uiLang={lang} footerLtr hideButtonChevrons />
      </StageRoot>
    </SessionWorkspaceProvider>
  );
}

export function GrammarRule1PartsOfSpeech({
  variant = "standalone",
  sessionPaused = false,
  resetNonce,
  onBackStep,
  onCompleteStep,
  onProgressReport,
  onExit,
  onNextRule,
}: GrammarRule1PartsOfSpeechProps) {
  if (variant === "embedded") {
    return (
      <GrammarRule1PartsOfSpeechCore
        variant="embedded"
        sessionPaused={sessionPaused}
        resetNonce={resetNonce}
        onBackStep={onBackStep}
        onCompleteStep={onCompleteStep}
        onProgressReport={onProgressReport}
      />
    );
  }

  return <GrammarRule1PartsOfSpeechStandalone onExit={onExit} onNextRule={onNextRule} />;
}
