import { Link } from "@tanstack/react-router";
import { VOCAB_LEVEL_CATALOG, getLevelProgressStats } from "@/lib/simple/vocab-stage/engine";
import type { VocabCefrLevel, VocabStageStoreSlice } from "@/lib/simple/vocab-stage/schemas";
import type { UiLang } from "@/content/simple/ui-strings";

interface VocabLevelGridProps {
  vocabStage: VocabStageStoreSlice;
  myWordsCount?: number;
  mistakesCount?: number;
  lang: UiLang;
  onSelectLevel: (cefr: VocabCefrLevel) => void;
}

export function VocabLevelGrid({
  vocabStage,
  myWordsCount = 0,
  mistakesCount = 0,
  lang,
  onSelectLevel,
}: VocabLevelGridProps) {
  const isAr = lang === "ar";

  return (
    <div className="dh-fade-up mx-auto w-full max-w-5xl space-y-6">
      <header dir={isAr ? "rtl" : "ltr"}>
        <h1
          className={`text-3xl font-extrabold tracking-tight text-[#f4f1f0] ${isAr ? "dh-ar" : ""}`}
        >
          {isAr ? "الكلمات" : "Words"}
        </h1>
        <p className={`mt-1 text-sm text-[#a8a2a3] ${isAr ? "dh-ar" : ""}`}>
          {isAr ? "اختر مستواك" : "Choose your level"}
        </p>
      </header>

      <section
        aria-label={isAr ? "مستويات المفردات" : "Vocabulary levels"}
        className="grid grid-cols-1 gap-3.5 sm:grid-cols-2"
      >
        {VOCAB_LEVEL_CATALOG.map((level) => {
          const stats = getLevelProgressStats(vocabStage, level.cefr);
          const isActive = stats.active;
          const subtitle = isAr ? level.subtitleAr : level.subtitleEn;

          return (
            <button
              key={level.cefr}
              type="button"
              disabled={!isActive}
              onClick={() => {
                if (isActive) onSelectLevel(level.cefr);
              }}
              aria-label={`${level.cefr} — ${level.labelEn}${!isActive ? " (Coming soon)" : ""}`}
              className={`group flex flex-col justify-between rounded-[16px] border p-6 text-left transition-[border-color,transform] duration-200 ${
                isActive
                  ? "cursor-pointer border-[#2b2728] bg-[#1b1819] hover:-translate-y-0.5 hover:border-[#2fd37a]"
                  : "cursor-not-allowed border-[#2b2728]/70 bg-[#1b1819]/75 opacity-70"
              }`}
            >
              <div>
                <span
                  className={`mb-4 inline-flex size-8 items-center justify-center rounded-[9px] text-xs font-extrabold ${
                    isActive
                      ? "bg-[#2fd37a] text-[#07130c]"
                      : "border border-[#2b2728] bg-[#141112] text-[#a8a2a3]"
                  }`}
                >
                  {level.cefr}
                </span>

                <div dir={isAr ? "rtl" : "ltr"}>
                  <p className="text-lg font-extrabold text-[#f4f1f0]">
                    {level.cefr} — {isAr ? level.labelAr : level.labelEn}
                  </p>
                  {subtitle && (
                    <p
                      className={`mt-1 text-xs ${
                        isActive ? "text-[#a8a2a3]" : "text-[#8a8587]"
                      } ${isAr ? "dh-ar" : ""}`}
                    >
                      {subtitle}
                    </p>
                  )}
                </div>
              </div>

              <div className="mt-5 space-y-2">
                <div className="h-1.5 w-full overflow-hidden rounded-full bg-[#2b2728]">
                  <div
                    className="h-full rounded-full bg-[#2fd37a] transition-[width] duration-500"
                    style={{ width: `${isActive ? stats.pct : 0}%` }}
                  />
                </div>
                <p className="dh-simple-tabular text-xs font-semibold text-[#a8a2a3]">
                  {isActive
                    ? isAr
                      ? `${stats.passedCount} / ${stats.total} كلمة`
                      : `${stats.passedCount} / ${stats.total} words`
                    : isAr
                      ? "0 / — كلمة"
                      : "0 / — words"}
                </p>
              </div>
            </button>
          );
        })}
      </section>

      <nav
        aria-label={isAr ? "قوائم المفردات المحفوظة" : "Word lists and saved words"}
        className="flex flex-wrap items-center gap-x-5 gap-y-2 pt-2 text-xs font-semibold text-[#a8a2a3]"
      >
        <Link
          to="/words"
          search={{ tab: "my_words" }}
          className="transition-colors hover:text-[#2fd37a]"
        >
          {isAr ? `كلماتي (${myWordsCount})` : `My Words (${myWordsCount})`}
        </Link>
        <Link
          to="/words"
          search={{ tab: "list_350" }}
          className="transition-colors hover:text-[#2fd37a]"
        >
          {isAr ? "قائمة 350" : "350 List"}
        </Link>
        <Link
          to="/words"
          search={{ tab: "oxford" }}
          className="transition-colors hover:text-[#2fd37a]"
        >
          {isAr ? "أكسفورد" : "Oxford"}
        </Link>
        <Link
          to="/words"
          search={{ tab: "mistakes" }}
          className="transition-colors hover:text-[#2fd37a]"
        >
          {isAr ? `الأخطاء (${mistakesCount})` : `Mistakes (${mistakesCount})`}
        </Link>
      </nav>
    </div>
  );
}
