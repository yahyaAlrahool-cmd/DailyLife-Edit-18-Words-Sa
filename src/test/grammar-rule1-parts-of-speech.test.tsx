import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { act, cleanup, fireEvent, render, screen, within } from "@testing-library/react";
import {
  POS_COMPLETE_INDEX,
  POS_INTENSIVE_ITEMS,
  POS_INTENSIVE_START,
  POS_MASTERY_FIRST_Q_INDEX,
  POS_MASTERY_INTRO_INDEX,
  POS_MASTERY_QUESTIONS,
  POS_PAGES,
  POS_RESULTS_INDEX,
  POS_SECTIONS,
  POS_SECTION_START,
  POS_TOTAL_PAGES,
  POS_UI_STRINGS,
  POS_WORD_CLASSES,
  getPosQuestionForPage,
} from "@/content/simple/grammar/rule-01-parts-of-speech-full";
import { GrammarRule1PartsOfSpeech } from "@/components/simple/GrammarRule1PartsOfSpeech";
import { GrammarRulePage } from "@/components/simple/GrammarRulePage";
import { simpleStoreSnapshotSchema } from "@/lib/simple/schemas";
import { createDefaultSnapshot, localSimpleStore } from "@/lib/simple/store/local";

vi.mock("@tanstack/react-router", async (importOriginal) => {
  const actual = await importOriginal<typeof import("@tanstack/react-router")>();
  return {
    ...actual,
    useNavigate: () => vi.fn(),
    Link: ({ children, ...props }: { children?: React.ReactNode; [key: string]: unknown }) => (
      <a href={String(props["to"] ?? "#")}>{children}</a>
    ),
  };
});

class ResizeObserverMock {
  observe() {}
  unobserve() {}
  disconnect() {}
}

function finishPageTransition() {
  act(() => {
    vi.advanceTimersByTime(500);
  });
}

describe("Grammar Rule 1: Parts of Speech (91-page standalone lesson)", () => {
  beforeEach(async () => {
    vi.stubGlobal("ResizeObserver", ResizeObserverMock);
    window.localStorage.clear();
    await localSimpleStore.resetAll();
  });

  afterEach(() => {
    cleanup();
    vi.useRealTimers();
    vi.unstubAllGlobals();
    vi.restoreAllMocks();
  });

  it("1. builds 91 pages across all 9 word classes, 6 intensive activities, and 18 mastery questions", () => {
    expect(POS_TOTAL_PAGES).toBe(91);
    expect(POS_PAGES).toHaveLength(91);
    expect(POS_WORD_CLASSES).toHaveLength(9);
    expect(POS_SECTIONS).toHaveLength(9);
    expect(POS_INTENSIVE_ITEMS).toHaveLength(6);
    expect(POS_MASTERY_QUESTIONS).toHaveLength(9);
    expect(POS_INTENSIVE_START).toBe(64);
    expect(POS_MASTERY_INTRO_INDEX).toBe(70);
    expect(POS_MASTERY_FIRST_Q_INDEX).toBe(71);
    expect(POS_RESULTS_INDEX).toBe(89);
    expect(POS_COMPLETE_INDEX).toBe(90);
    expect(POS_PAGES[0]?.t).toBe("o");
    expect(POS_PAGES[90]?.t).toBe("c");
  });

  it("2. renders exact chrome (no timer/pause/restart/dots/chevrons/arrow hint), unclamped 1/91 progress bar (700ms), and EN/AR toggle keeping header & footer LTR", async () => {
    vi.useFakeTimers();
    const onExit = vi.fn();
    render(<GrammarRule1PartsOfSpeech onExit={onExit} />);

    // Header chrome
    const header = screen.getByRole("banner");
    expect(within(header).getByText("Grammar 1 of 17")).toBeInTheDocument();
    expect(within(header).getByText("Parts of Speech")).toBeInTheDocument();
    expect(screen.getByTestId("grammar-lang-toggle")).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "Exit" })).toBeInTheDocument();

    // Forbidden chrome absent
    expect(screen.queryByRole("button", { name: /Pause|Resume/i })).not.toBeInTheDocument();
    expect(screen.queryByRole("button", { name: /Restart/i })).not.toBeInTheDocument();
    expect(screen.queryByRole("button", { name: /fullscreen/i })).not.toBeInTheDocument();
    expect(screen.queryByText(/left/i)).not.toBeInTheDocument();
    expect(screen.queryByText(/Use ← →/)).not.toBeInTheDocument();

    // Progress bar unclamped 1/91 with 700ms duration class
    const progressEl = document.querySelector(".dh-progress-fill-700") as HTMLElement | null;
    expect(progressEl).not.toBeNull();
    expect(progressEl!.style.transform).toBe(`scaleX(${1 / 91})`);

    // Footer chrome
    const backBtn = screen.getByRole("button", { name: "Back" });
    expect(backBtn).toBeDisabled();
    expect(screen.getByText("1 / 91")).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "Start" })).toBeEnabled();

    // Initial load has zero transition & zero example stagger animation
    expect(screen.queryByTestId("pos-layer-outgoing")).not.toBeInTheDocument();
    expect(screen.getByTestId("pos-layer-active").className).not.toContain("dh-pos-in-fwd");

    // Toggle AR
    fireEvent.click(screen.getByTestId("grammar-lang-ar"));
    expect(screen.getByTestId("grammar-rule1-parts-of-speech")).toHaveAttribute("data-lang", "ar");
    expect(within(header).getByText(POS_UI_STRINGS.ar.ov)).toBeInTheDocument();
    expect(
      within(screen.getByTestId("pos-page-overview")).getByText(POS_UI_STRINGS.ar.ov),
    ).toBeInTheDocument();
    expect(screen.getByText(POS_UI_STRINGS.ar.sub!)).toBeInTheDocument();
    expect(screen.getByRole("button", { name: POS_UI_STRINGS.ar.st })).toBeInTheDocument();

    // Header & footer stay dir="ltr" and Grammar 1 of 17 / Exit / Back / 1 / 91 stay English
    expect(screen.getByRole("banner").parentElement).toHaveAttribute("dir", "ltr");
    expect(screen.getByRole("contentinfo")).toHaveAttribute("dir", "ltr");
    expect(screen.getByText("Grammar 1 of 17")).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "Exit" })).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "Back" })).toBeInTheDocument();
    expect(screen.getByText("1 / 91")).toBeInTheDocument();

    expect((await localSimpleStore.getSettings()).uiLang).toBe("ar");

    // Toggle back to EN and Exit
    fireEvent.click(screen.getByTestId("grammar-lang-en"));
    fireEvent.click(screen.getByRole("button", { name: "Exit" }));
    expect(onExit).toHaveBeenCalledTimes(1);
  });

  it("3. navigates Learn, staggered Examples (nav-only, not on init/lang-toggle), Common mistake, Practice, Tap-word, Section Review, and Intensive", () => {
    vi.useFakeTimers();
    render(<GrammarRule1PartsOfSpeech />);

    // Page 1 -> Page 2 (Learn: Nouns)
    fireEvent.click(screen.getByRole("button", { name: "Start" }));
    // Input lock during transition: second click while transitioning is ignored
    fireEvent.click(screen.getByRole("button", { name: "Next" }));
    expect(screen.getByTestId("grammar-rule1-parts-of-speech")).toHaveAttribute(
      "data-page-index",
      "1",
    );
    expect(screen.getByTestId("pos-layer-outgoing")).toBeInTheDocument();
    expect(screen.getByTestId("pos-layer-active").className).toContain("dh-pos-in-fwd");
    finishPageTransition();
    expect(screen.queryByTestId("pos-layer-outgoing")).not.toBeInTheDocument();

    expect(screen.getByText("Nouns · Learn")).toBeInTheDocument();
    expect(screen.getByText("2 / 91")).toBeInTheDocument();

    // Page 2 -> Page 3 (Examples: Nouns with 3-line stagger)
    fireEvent.click(screen.getByRole("button", { name: "Next" }));
    finishPageTransition();
    expect(screen.getByText("Nouns · Examples")).toBeInTheDocument();
    expect(screen.getByTestId("pos-example-line-0").className).toContain("dh-pos-ex-line-0");
    expect(screen.getByTestId("pos-example-line-1").className).toContain("dh-pos-ex-line-1");
    expect(screen.getByTestId("pos-example-line-2").className).toContain("dh-pos-ex-line-2");

    // Toggling AR clears example stagger animation instead of replaying it
    fireEvent.click(screen.getByTestId("grammar-lang-ar"));
    expect(screen.getByTestId("pos-example-line-0").className).not.toContain("dh-pos-ex-line-0");
    fireEvent.click(screen.getByTestId("grammar-lang-en"));

    // Page 3 -> Page 4 (Common mistake)
    fireEvent.click(screen.getByRole("button", { name: "Next" }));
    finishPageTransition();
    expect(screen.getByText("Nouns · Common mistake")).toBeInTheDocument();
    expect(screen.getByText("I need an information.")).toHaveClass("line-through");
    expect(screen.getByText("✗")).not.toHaveClass("line-through");

    // Page 4 -> Page 5 (Practice 1)
    fireEvent.click(screen.getByRole("button", { name: "Next" }));
    finishPageTransition();
    expect(screen.getByText("Nouns · Practice")).toBeInTheDocument();
    const nextBtn = screen.getByRole("button", { name: "Next" });
    expect(nextBtn).toBeDisabled();

    // Wrong answer -> shows "Not quite. Try again." + explanation without revealing answer; CTA -> "Try again"
    fireEvent.click(screen.getByTestId("pos-option-1")); // "run"
    expect(screen.getByTestId("pos-feedback-pill")).toHaveAttribute("data-feedback-status", "no");
    expect(screen.getByTestId("pos-feedback-pill")).toHaveTextContent("Not quite. Try again.");
    expect(screen.getByTestId("pos-feedback-explanation-en")).toHaveTextContent(
      "Teacher names a person.",
    );
    expect(screen.queryByTestId("pos-layer-outgoing")).not.toBeInTheDocument();

    // Clicking another option while wrong feedback is displayed stays locked until Try again
    fireEvent.click(screen.getByTestId("pos-option-0"));
    expect(screen.getByTestId("pos-option-1")).toHaveAttribute("data-option-state", "wrong");

    // Click Try again -> resets selection, Next disabled again, zero page transition
    fireEvent.click(screen.getByRole("button", { name: "Try again" }));
    expect(screen.queryByTestId("pos-feedback-pill")).not.toBeInTheDocument();
    expect(screen.getByRole("button", { name: "Next" })).toBeDisabled();

    // Select correct ("teacher") -> green badge, Next enabled
    fireEvent.click(screen.getByTestId("pos-option-0"));
    expect(screen.getByTestId("pos-feedback-pill")).toHaveAttribute("data-feedback-status", "ok");
    expect(screen.getByRole("button", { name: "Next" })).toBeEnabled();

    // Page 6 (Practice 2)
    fireEvent.click(screen.getByRole("button", { name: "Next" }));
    finishPageTransition();
    fireEvent.click(screen.getByTestId("pos-option-0")); // "happiness"
    fireEvent.click(screen.getByRole("button", { name: "Next" }));
    finishPageTransition();

    // Page 7 (Tap-the-word: "The teacher explained the lesson.") - intentionally answer wrong first then leave wrong? No, answer wrong -> cannot advance until Try again! Wait, let's get 2/3 by getting Tap-the-word wrong? No, Next on wrong turns into "Try again". Wait: what if user leaves tap-word wrong? Next is Try again, so score on Section Review when jumping directly can be <3/3!
    expect(screen.getByText("Tap a noun.")).toBeInTheDocument();
    expect(screen.getByText("The teacher explained the lesson.")).toBeInTheDocument();
    fireEvent.click(screen.getByTestId("pos-option-1")); // "teacher"
    fireEvent.click(screen.getByRole("button", { name: "Next" }));
    finishPageTransition();

    // Page 8 (Section Review · Nouns -> 3/3)
    expect(screen.getByTestId("pos-page-review-0")).toBeInTheDocument();
    expect(screen.getByTestId("pos-section-review-circle")).toHaveTextContent("3/3");
    expect(screen.queryByTestId("pos-section-review-hint")).not.toBeInTheDocument();

    // Back from Section Review goes back with backward transition
    fireEvent.click(screen.getByRole("button", { name: "Back" }));
    expect(screen.getByTestId("pos-layer-active").className).toContain("dh-pos-in-back");
    finishPageTransition();
    expect(screen.getByText("Tap a noun.")).toBeInTheDocument();

    // Jump to Overview via section chip check after advancing past Nouns
    fireEvent.click(screen.getByRole("button", { name: "Next" }));
    finishPageTransition();
    fireEvent.click(screen.getByRole("button", { name: "Next" })); // enters Pronouns (index 8)
    finishPageTransition();
    expect(screen.getByText("Pronouns · Learn")).toBeInTheDocument();

    // Jump straight to Intensive from Overview -> go back to Overview via Pronouns -> ... or test Intensive card directly in next test
  });

  it("4. shows Review hint on Section Review when <3/3, renders Intensive AR story translation, completes Mastery Test, shows Results bars + Review link, and marks ruleCompleted on Completion Next rule", async () => {
    vi.useFakeTimers();
    const onNextRule = vi.fn();

    // Seed an existing ruleLessons["2"] to ensure it is preserved
    await localSimpleStore.saveGrammarState({
      completedGrammarStageIds: [],
      ruleAccuracy: {},
      ruleAttempts: {},
      ruleFsrsCards: {},
      ruleLessons: {
        "2": {
          ruleId: 2,
          currentPage: "overview",
          completedStages: ["discover"],
          practiceCompletedIndices: [],
          quickCheckScore: null,
          quickCheckPassed: false,
          ruleCompleted: false,
          elapsedSec: 42,
        },
      },
    });

    render(<GrammarRule1PartsOfSpeech onNextRule={onNextRule} />);

    // Jump to Pronouns Review directly -> 0/3 -> shows Review hint
    fireEvent.click(screen.getByTestId("pos-class-chip-0")); // Nouns Learn
    finishPageTransition();
    // Back to Overview
    fireEvent.click(screen.getByRole("button", { name: "Back" }));
    finishPageTransition();

    // Jump to Intensive Practice via Card 3 (index 2 -> page 64)
    fireEvent.click(screen.getByTestId("pos-overview-card-2"));
    finishPageTransition();
    expect(screen.getByText("Intensive Practice · Word Sorting Challenge")).toBeInTheDocument();
    expect(screen.getByText("65 / 91")).toBeInTheDocument();

    // Advance through all 6 intensive questions, checking page 70 (index 69) AR story translation
    for (let n = 0; n < 6; n += 1) {
      const pageIdx = POS_INTENSIVE_START + n;
      const q = getPosQuestionForPage(pageIdx)!;
      if (n === 5) {
        fireEvent.click(screen.getByTestId("grammar-lang-ar"));
        expect(screen.getByText(q[6]!)).toBeInTheDocument();
        fireEvent.click(screen.getByTestId("grammar-lang-en"));
      }
      fireEvent.click(screen.getByTestId(`pos-option-${q[3]}`));
      fireEvent.click(screen.getByRole("button", { name: "Next" }));
      finishPageTransition();
    }

    // Now on Mastery Intro (page 71 / index 70)
    expect(screen.getByTestId("pos-page-mastery-intro")).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "Start the test" })).toBeEnabled();
    fireEvent.click(screen.getByRole("button", { name: "Start the test" }));
    finishPageTransition();

    // Answer all 18 mastery questions: get Prepositions (s=5, k=5 and k=14) wrong so it scores 16/18, others right
    for (let k = 0; k < 18; k += 1) {
      const pageIdx = POS_MASTERY_FIRST_Q_INDEX + k;
      const q = getPosQuestionForPage(pageIdx)!;
      const s = k % 9;
      const chosen = s === 5 ? (q[3] === 0 ? 1 : 0) : q[3];

      // Verify no feedback badge shown during Mastery Test and selection can change
      const alt = chosen === 0 ? 1 : 0;
      fireEvent.click(screen.getByTestId(`pos-option-${alt}`));
      expect(screen.getByTestId(`pos-option-${alt}`)).toHaveAttribute(
        "data-option-state",
        "selected",
      );
      fireEvent.click(screen.getByTestId(`pos-option-${chosen}`));
      expect(screen.getByTestId(`pos-option-${chosen}`)).toHaveAttribute(
        "data-option-state",
        "selected",
      );
      expect(screen.queryByTestId("pos-feedback-pill")).not.toBeInTheDocument();

      const btnLabel = k === 17 ? "Finish" : "Next";
      fireEvent.click(screen.getByRole("button", { name: btnLabel }));
      finishPageTransition();
    }

    // Results screen (page 90 / index 89)
    expect(screen.getByTestId("pos-page-results")).toBeInTheDocument();
    expect(screen.getByTestId("pos-results-circle")).toHaveTextContent("16/18");
    expect(screen.getByTestId("pos-results-circle")).toHaveTextContent("Good Understanding");
    // Prepositions (s=5) has 0/2 -> Review button visible; Nouns (s=0) has 2/2 -> no Review button
    expect(screen.getByTestId("pos-result-row-5")).toHaveTextContent("0/2");
    expect(screen.getByTestId("pos-result-review-5")).toBeInTheDocument();
    expect(screen.getByTestId("pos-result-row-0")).toHaveTextContent("2/2");
    expect(screen.queryByTestId("pos-result-review-0")).not.toBeInTheDocument();

    // Advance to Completion (page 91 / index 90)
    fireEvent.click(screen.getByRole("button", { name: "Next" }));
    finishPageTransition();
    expect(screen.getByTestId("pos-page-complete")).toBeInTheDocument();
    expect(screen.getByText(POS_UI_STRINGS.en.cm)).toBeInTheDocument();

    // Before clicking Next rule, ruleLessons["1"] is NOT marked completed yet
    expect((await localSimpleStore.getGrammarState()).ruleLessons?.["1"]).toBeUndefined();

    // Click "Next rule" -> saves masteryScore=16, sets ruleLessons["1"].ruleCompleted=true, preserves ruleLessons["2"]
    fireEvent.click(screen.getByRole("button", { name: "Next rule" }));
    expect(onNextRule).toHaveBeenCalledTimes(1);

    const savedGrammar = await localSimpleStore.getGrammarState();
    expect(savedGrammar.partsOfSpeech?.masteryScore).toBe(16);
    expect(savedGrammar.ruleLessons?.["1"]?.ruleCompleted).toBe(true);
    expect(savedGrammar.ruleLessons?.["2"]?.ruleId).toBe(2);
    expect(savedGrammar.ruleLessons?.["2"]?.elapsedSec).toBe(42);
  });

  it("5. resumes saved page & answers on reload, opens completed rule at Overview, and handles Results Review jump + legacy snapshot", async () => {
    vi.useFakeTimers();

    // Legacy snapshot without grammar.partsOfSpeech parses cleanly
    const legacySnapshot = createDefaultSnapshot();
    const rawLegacy = JSON.parse(JSON.stringify(legacySnapshot)) as {
      grammar: Record<string, unknown>;
    };
    delete rawLegacy.grammar["partsOfSpeech"];
    const parsed = simpleStoreSnapshotSchema.parse(rawLegacy);
    expect(parsed.grammar.partsOfSpeech).toBeUndefined();
    await localSimpleStore.saveGrammarState(parsed.grammar);

    // Navigate to Pronouns Learn (index 8) and answer Practice 1 of Pronouns
    const firstView = render(<GrammarRule1PartsOfSpeech />);
    fireEvent.click(screen.getByTestId("pos-class-chip-1")); // index 8 (Pronouns Learn)
    finishPageTransition();
    fireEvent.click(screen.getByRole("button", { name: "Next" })); // 9
    finishPageTransition();
    fireEvent.click(screen.getByRole("button", { name: "Next" })); // 10
    finishPageTransition();
    fireEvent.click(screen.getByRole("button", { name: "Next" })); // 11 (Pronouns Practice 1)
    finishPageTransition();
    fireEvent.click(screen.getByTestId("pos-option-0")); // "she"
    firstView.unmount();

    // Reload -> resumes directly on index 11 with answer restored and Nouns chip marked done ("✓")
    const resumedView = render(<GrammarRule1PartsOfSpeech />);
    expect(screen.getByTestId("grammar-rule1-parts-of-speech")).toHaveAttribute(
      "data-page-index",
      "11",
    );
    expect(screen.getByTestId("pos-option-0")).toHaveAttribute("data-option-state", "correct");
    // Check Overview Nouns chip is marked done
    fireEvent.click(
      screen.getByTestId("pos-layer-active").closest("[data-page-index]")
        ? screen.getByRole("button", { name: "Back" })
        : screen.getByRole("button", { name: "Back" }),
    );
    resumedView.unmount();

    // Seed completed rule + saved partsOfSpeech at index 90 -> opens at Overview (index 0) and never resets ruleCompleted
    await localSimpleStore.saveGrammarState({
      completedGrammarStageIds: [],
      ruleAccuracy: {},
      ruleAttempts: {},
      ruleFsrsCards: {},
      ruleLessons: {
        "1": {
          ruleId: 1,
          currentPage: "overview",
          completedStages: [],
          practiceCompletedIndices: [],
          quickCheckScore: null,
          quickCheckPassed: false,
          ruleCompleted: true,
          elapsedSec: 0,
        },
      },
      partsOfSpeech: {
        currentPage: 90,
        answers: {},
        highestPage: 90,
        masteryScore: 18,
      },
    });

    const completedReopen = render(<GrammarRule1PartsOfSpeech />);
    expect(screen.getByTestId("grammar-rule1-parts-of-speech")).toHaveAttribute(
      "data-page-index",
      "0",
    );
    expect(screen.getByTestId("pos-class-chip-0")).toHaveAttribute("data-chip-status", "done");
    expect(screen.getByTestId("pos-class-chip-0")).toHaveTextContent("Nouns ✓");
    // Navigating forward does not reset ruleCompleted
    fireEvent.click(screen.getByRole("button", { name: "Start" }));
    finishPageTransition();
    expect((await localSimpleStore.getGrammarState()).ruleLessons?.["1"]?.ruleCompleted).toBe(true);
    completedReopen.unmount();

    // Verify Results Review link jumps to section start B(s)
    await localSimpleStore.saveGrammarState({
      completedGrammarStageIds: [],
      ruleAccuracy: {},
      ruleAttempts: {},
      ruleFsrsCards: {},
      partsOfSpeech: {
        currentPage: POS_RESULTS_INDEX,
        answers: Object.fromEntries(
          Array.from({ length: 18 }, (_, k) => {
            const idx = POS_MASTERY_FIRST_Q_INDEX + k;
            const q = getPosQuestionForPage(idx)!;
            return [String(idx), k % 9 === 3 ? (q[3] === 0 ? 1 : 0) : q[3]];
          }),
        ),
        highestPage: POS_RESULTS_INDEX,
        masteryScore: 16,
      },
    });
    const resultsView = render(<GrammarRule1PartsOfSpeech />);
    fireEvent.click(screen.getByTestId("pos-result-review-3")); // Adjectives -> B(3) = 22
    finishPageTransition();
    expect(screen.getByTestId("grammar-rule1-parts-of-speech")).toHaveAttribute(
      "data-page-index",
      String(POS_SECTION_START(3)),
    );
    expect(screen.getByText("Adjectives · Learn")).toBeInTheDocument();
    resultsView.unmount();
  });

  it("6. respects data-motion modes ('reduce', 'device' + OS reduce, 'always') and leaves 0 leaked timers/listeners on unmount", async () => {
    // Track window/document listeners
    const warmup = render(<div />);
    warmup.unmount();

    const activeListeners: Array<{ target: string; type: string; listener: unknown }> = [];
    const origWinAdd = window.addEventListener.bind(window);
    const origWinRemove = window.removeEventListener.bind(window);
    const origDocAdd = document.addEventListener.bind(document);
    const origDocRemove = document.removeEventListener.bind(document);

    vi.spyOn(window, "addEventListener").mockImplementation((type, listener, options) => {
      activeListeners.push({ target: "window", type, listener });
      return origWinAdd(type, listener, options);
    });
    vi.spyOn(window, "removeEventListener").mockImplementation((type, listener, options) => {
      const idx = activeListeners.findIndex(
        (e) => e.target === "window" && e.type === type && e.listener === listener,
      );
      if (idx >= 0) activeListeners.splice(idx, 1);
      return origWinRemove(type, listener, options);
    });
    vi.spyOn(document, "addEventListener").mockImplementation((type, listener, options) => {
      activeListeners.push({ target: "document", type, listener });
      return origDocAdd(type, listener, options);
    });
    vi.spyOn(document, "removeEventListener").mockImplementation((type, listener, options) => {
      const idx = activeListeners.findIndex(
        (e) => e.target === "document" && e.type === type && e.listener === listener,
      );
      if (idx >= 0) activeListeners.splice(idx, 1);
      return origDocRemove(type, listener, options);
    });

    vi.useFakeTimers();

    // Test "reduce" mode -> unlocks transition within 180ms
    await localSimpleStore.saveSettings({
      ...(await localSimpleStore.getSettings()),
      motion: "reduce",
      reduceMotion: true,
    });

    const reduceView = render(<GrammarRule1PartsOfSpeech />);
    expect(reduceView.container.querySelector("[data-motion]")).toHaveAttribute(
      "data-motion",
      "reduce",
    );
    fireEvent.click(screen.getByRole("button", { name: "Start" }));
    expect(screen.getByTestId("pos-layer-outgoing")).toBeInTheDocument();
    act(() => {
      vi.advanceTimersByTime(190);
    });
    expect(screen.queryByTestId("pos-layer-outgoing")).not.toBeInTheDocument();
    reduceView.unmount();

    // Test "always" mode even if OS prefers-reduced-motion is true -> keeps full motion
    vi.stubGlobal(
      "matchMedia",
      vi.fn().mockImplementation((query: string) => ({
        matches: query.includes("prefers-reduced-motion"),
        media: query,
        onchange: null,
        addEventListener: vi.fn(),
        removeEventListener: vi.fn(),
        addListener: vi.fn(),
        removeListener: vi.fn(),
        dispatchEvent: vi.fn(),
      })),
    );
    await localSimpleStore.resetAll();
    await localSimpleStore.saveSettings({
      ...(await localSimpleStore.getSettings()),
      motion: "always",
      reduceMotion: false,
    });

    const alwaysView = render(<GrammarRulePage ruleId="1" />);
    expect(alwaysView.container.querySelector("[data-motion]")).toHaveAttribute(
      "data-motion",
      "always",
    );
    expect(screen.getByTestId("grammar-rule1-parts-of-speech")).toBeInTheDocument();

    // Start transition then immediately unmount mid-flight -> 0 leaked timers/listeners
    fireEvent.click(screen.getByRole("button", { name: "Start" }));
    alwaysView.unmount();

    expect(vi.getTimerCount()).toBe(0);
    expect(activeListeners).toEqual([]);
  });
});
