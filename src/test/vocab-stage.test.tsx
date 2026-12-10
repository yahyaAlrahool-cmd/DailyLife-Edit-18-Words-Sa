import { useMemo, useState } from "react";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { OXFORD_A1_FIRST_50 } from "@/content/simple/vocab/oxford-a1-first-50";
import {
  auditEntryCoverageInText,
  buildConnectedReadingForEntries,
  buildPickWordsCustomReading,
  buildTextBasedWritingExercises,
  buildVocabularyWritingExercises,
} from "@/content/simple/vocab/oxford-a1-readings";
import {
  analyzeSpeakingAttempt,
  buildUnifiedWritingBItem,
  buildVocabAssessmentItems,
  buildVocabStageReport,
  createVocabStageRun,
  evaluateWritingSubmission,
  getLevelProgressStats,
  getNextEligibleAssignment,
  getNextSequentialAssignment,
  getOrBuildReadingArtifact,
  getRevisionAssignment,
  getSessionPracticedWordSet,
  gradeVocabAssessment,
  splitReadingIntoSentences,
} from "@/lib/simple/vocab-stage/engine";
import {
  createDefaultVocabStageSlice,
  oxfordVocabularyEntrySchema,
} from "@/lib/simple/vocab-stage/schemas";
import { localSimpleStore } from "@/lib/simple/store/local";
import { getVocabFullscreenActive } from "@/lib/simple/vocab-stage/session-overlay";
import { WordsHubPage } from "@/components/simple/WordsHubPage";

vi.mock("@tanstack/react-router", () => ({
  Link: ({
    to,
    children,
    className,
  }: {
    to: string;
    children: React.ReactNode;
    className?: string;
  }) => (
    <a href={to} className={className}>
      {children}
    </a>
  ),
}));

describe("Daily Hour Words Experience (Oxford A1)", () => {
  beforeEach(async () => {
    cleanup();
    await localSimpleStore.resetAll();
  });

  it("contains all 50 Oxford A1 entries in strict order with complete bilingual metadata", () => {
    expect(OXFORD_A1_FIRST_50).toHaveLength(50);
    expect(OXFORD_A1_FIRST_50[0]?.word).toBe("a, an");
    expect(OXFORD_A1_FIRST_50[49]?.word).toBe("awesome");

    OXFORD_A1_FIRST_50.forEach((entry, idx) => {
      expect(entry.order).toBe(idx + 1);
      expect(entry.cefr).toBe("A1");
      const parsed = oxfordVocabularyEntrySchema.safeParse(entry);
      expect(parsed.success, `Entry #${entry.order} (${entry.word}) failed validation`).toBe(true);
      expect(entry.examples).toHaveLength(5);
      expect(entry.collocations.length).toBeGreaterThanOrEqual(2);
    });
  });

  it("skips both Known (placement) and Learned (completed) words in strict Oxford order for any requested count", () => {
    let slice = createDefaultVocabStageSlice();

    // Mark #1 ('a, an') and #2 ('about') as known, #3 ('above') as learned
    slice = {
      ...slice,
      knownByLevel: {
        ...slice.knownByLevel,
        A1: [OXFORD_A1_FIRST_50[0]!.id, OXFORD_A1_FIRST_50[1]!.id],
      },
      completedByLevel: {
        ...slice.completedByLevel,
        A1: [OXFORD_A1_FIRST_50[2]!.id],
      },
      completedEntryIds: [OXFORD_A1_FIRST_50[2]!.id],
    };

    const stats = getLevelProgressStats(slice, "A1");
    expect(stats.total).toBe(50);
    expect(stats.knownCount).toBe(2);
    expect(stats.learnedCount).toBe(1);
    expect(stats.passedCount).toBe(3);
    expect(stats.remainingCount).toBe(47);
    expect(stats.pct).toBe(6);

    const plan5 = getNextEligibleAssignment(slice, "A1", 5);
    expect(plan5.mode).toBe("sequential");
    expect(plan5.entries.map((e) => e.order)).toEqual([4, 5, 6, 7, 8]);

    // Legacy helpers still respect passed words
    const legacyNext = getNextSequentialAssignment(slice, 10);
    expect(legacyNext.entries[0]?.order).toBe(4);
    const rev = getRevisionAssignment(1, 10);
    expect(rev.mode).toBe("revision");
  });

  it("generates and caches 100% covering connected readings for arbitrary non-contiguous slices", () => {
    const arbitrarySlices = [
      OXFORD_A1_FIRST_50.slice(0, 1),
      [
        OXFORD_A1_FIRST_50[3]!,
        OXFORD_A1_FIRST_50[7]!,
        OXFORD_A1_FIRST_50[19]!,
        OXFORD_A1_FIRST_50[45]!,
      ],
      OXFORD_A1_FIRST_50.slice(0, 10),
      OXFORD_A1_FIRST_50.slice(0, 50),
    ];

    let slice = createDefaultVocabStageSlice();
    for (const entries of arbitrarySlices) {
      const reading = buildConnectedReadingForEntries(entries);
      const fullText = reading.paragraphs.map((p) => p.text).join(" ");
      const audit = auditEntryCoverageInText(entries, fullText);
      expect(audit.coveragePct).toBe(100);
      expect(audit.missingEntryIds).toEqual([]);

      const first = getOrBuildReadingArtifact(slice, entries);
      expect(first.cached).toBe(false);
      slice = { ...slice, cachedReadings: first.updatedCache };
      const second = getOrBuildReadingArtifact(slice, entries);
      expect(second.cached).toBe(true);
      expect(second.reading.cacheKey).toBe(first.reading.cacheKey);
    }
  });

  it("splits connected readings into paired EN/AR sentences and evaluates Writing B free-writing", () => {
    const entries10 = OXFORD_A1_FIRST_50.slice(0, 10);
    const reading = buildConnectedReadingForEntries(entries10);
    const sentences = splitReadingIntoSentences(reading);
    expect(sentences.length).toBeGreaterThanOrEqual(3);
    expect(sentences.every((s) => s.text.length > 0 && s.arabic.length > 0)).toBe(true);

    const writingA = buildTextBasedWritingExercises(reading, entries10);
    const writingB = buildVocabularyWritingExercises(entries10, reading.cacheKey);
    const unifiedB = buildUnifiedWritingBItem(entries10, reading.cacheKey);

    expect(writingA.every((w) => w.activity === "text_based")).toBe(true);
    expect(writingB.every((w) => w.activity === "vocabulary_based")).toBe(true);
    expect(unifiedB.targetWords.length).toBeGreaterThanOrEqual(4);

    const badSub = evaluateWritingSubmission(
      unifiedB,
      "i am agree she arrive to the airport and gave me an advice",
      entries10,
    );
    expect(badSub.issuesEn.some((i) => i.includes("arrive to"))).toBe(true);
    expect(badSub.issuesEn.some((i) => i.includes("Advice"))).toBe(true);
    expect(badSub.issuesEn.some((i) => i.includes("agree"))).toBe(true);
  });

  it("marks acoustic speaking dimensions honestly as Uncertain without fabricating scores", () => {
    const entries5 = OXFORD_A1_FIRST_50.slice(0, 5);
    const reading = buildConnectedReadingForEntries(entries5);

    const analyzed = analyzeSpeakingAttempt({
      attempt: {
        storyId: reading.cacheKey,
        startedAt: new Date().toISOString(),
        durationMs: 0,
        audioBlob: null,
        transcript: "",
        wordEvents: [],
        hadError: true,
      },
      reading,
      targetEntries: entries5,
      micUnavailable: true,
    });

    expect(analyzed.micUnavailable).toBe(true);
    expect(analyzed.overallScorePct).toBeNull();
    const pronDim = analyzed.dimensions.find((d) => d.dimension === "pronunciation");
    expect(pronDim?.status).toBe("uncertain");
    expect(pronDim?.scorePct).toBeNull();
  });

  it("renders 4 level cards, runs placement word check with undo/summary, validates arbitrary word count, and completes a full 6-step session", async () => {
    render(<WordsHubPage />);

    // 1. Level Selection shows all 4 levels cleanly, with A2-B2 marked Coming soon
    expect(screen.getByText(/Choose your level/i)).toBeInTheDocument();
    expect(screen.getByRole("button", { name: /A1 — Beginner/i })).toBeEnabled();
    expect(screen.getByRole("button", { name: /A2 — Elementary/i })).toBeDisabled();
    expect(screen.getByRole("button", { name: /B1 — Intermediate/i })).toBeDisabled();
    expect(screen.getByRole("button", { name: /B2 — Upper-Intermediate/i })).toBeDisabled();
    expect(screen.getAllByText(/Coming soon/i)).toHaveLength(3);
    expect(screen.getByText("0 / 50 words")).toBeInTheDocument();

    // 2. Click A1 -> opens Placement Word Check at Word 1
    fireEvent.click(screen.getByRole("button", { name: /A1 — Beginner/i }));
    await waitFor(() => {
      expect(screen.getByText(/Word check · A1/i)).toBeInTheDocument();
      expect(screen.getByText("a, an")).toBeInTheDocument();
    });

    // Mark Word 1 known (Yes), then undo via Back, then mark No, then mark Word 2 Yes
    fireEvent.click(screen.getByRole("button", { name: /Yes · نعم/i }));
    await waitFor(() => expect(screen.getByText("about")).toBeInTheDocument());

    fireEvent.click(screen.getByRole("button", { name: /^Back$/i }));
    await waitFor(() => expect(screen.getByText("a, an")).toBeInTheDocument());

    fireEvent.click(screen.getByRole("button", { name: /No · لا/i }));
    await waitFor(() => expect(screen.getByText("about")).toBeInTheDocument());
    fireEvent.click(screen.getByRole("button", { name: /Yes · نعم/i }));

    // Finish remaining 48 words quickly via No so only #2 ('about') is Known
    for (let i = 2; i < 50; i += 1) {
      fireEvent.click(screen.getByRole("button", { name: /No · لا/i }));
    }

    await waitFor(() => {
      expect(screen.getByText(/1 known · 49 to learn/i)).toBeInTheDocument();
    });

    // Continue to Level Progress screen
    fireEvent.click(screen.getByRole("button", { name: /Continue/i }));
    await waitFor(() => {
      expect(screen.getByText("A1 — Beginner")).toBeInTheDocument();
      expect(screen.getByText("50")).toBeInTheDocument();
      expect(screen.getByText("49")).toBeInTheDocument();
    });

    // 3. Start Learning -> Word Count Picker with strict validation
    fireEvent.click(screen.getByRole("button", { name: /Start Learning/i }));
    const countInput = await screen.findByLabelText(/Number of words to learn today/i);
    const startBtn = screen.getByRole("button", { name: /^Start$/i });

    // Invalid inputs disable Start
    for (const invalid of ["0", "-2", "2.5", "50", ""]) {
      fireEvent.change(countInput, { target: { value: invalid } });
      expect(startBtn).toBeDisabled();
    }

    // Valid arbitrary number (3 words -> should assign #1 'a, an', #3 'above', #4 'across', skipping #2 'about')
    fireEvent.change(countInput, { target: { value: "3" } });
    expect(startBtn).toBeEnabled();
    fireEvent.click(startBtn);

    // 4. Step 1: Word Learning (single word focus, no image, Saved to My Words)
    await waitFor(() => {
      expect(screen.getAllByText(/word 1 of 3/i).length).toBeGreaterThan(0);
      expect(screen.getByText(/Saved to My Words/i)).toBeInTheDocument();
    });

    // Jump to Word 2 (should be 'above', skipping 'about' #2)
    fireEvent.click(screen.getByRole("button", { name: /^Next$/i }));
    await waitFor(() => {
      expect(screen.getByLabelText(/Type above/i)).toBeInTheDocument();
    });

    // Jump to Word 3 and Finish Step 1 -> Step 2 Reading
    fireEvent.click(screen.getByRole("button", { name: /^Next$/i }));
    await waitFor(() => expect(screen.getAllByText(/word 3 of 3/i).length).toBeGreaterThan(0));
    fireEvent.click(screen.getByRole("button", { name: /^Finish$/i }));

    // 5. Step 2: Reading (no technical coverage badge, AR toggle works)
    await waitFor(() => {
      expect(screen.getByText(/Connected reading · 3 words/i)).toBeInTheDocument();
    });
    expect(screen.queryByText(/Words Covered/i)).not.toBeInTheDocument();
    const arToggle = screen.getByRole("button", { name: /Toggle Arabic translation/i });
    fireEvent.click(arToggle);
    expect(arToggle).toHaveAttribute("aria-pressed", "true");

    // Advance to Step 3: Sentence-based Writing A (inline typing sentence by sentence)
    fireEvent.click(screen.getByRole("button", { name: /^Next$/i }));
    await waitFor(() => {
      expect(screen.getByText(/Sentence 1 of/i)).toBeInTheDocument();
      expect(screen.getByLabelText(/Type sentence 1 of/i)).toBeInTheDocument();
    });
    const sentenceStat = screen.getByText(/Sentence 1 of (\d+)/i).textContent ?? "";
    const totalSentences = Number(sentenceStat.match(/of (\d+)/)?.[1] ?? "1");
    for (let s = 0; s < totalSentences; s += 1) {
      fireEvent.click(screen.getByRole("button", { name: /^Next$/i }));
    }

    // Step 4: Writing B (clean free writing with assigned word chips & Check button)
    await waitFor(() => {
      expect(screen.getByText(/Write a short paragraph using these words/i)).toBeInTheDocument();
    });
    expect(screen.queryByText(/Model Answer/i)).not.toBeInTheDocument();
    const editorB = screen.getByRole("textbox");
    fireEvent.change(editorB, {
      target: { value: "Tariq sees a sign above the door across the street." },
    });
    fireEvent.click(screen.getByRole("button", { name: /^Check$/i }));
    await waitFor(() => {
      expect(screen.getByText(/Clear, natural writing/i)).toBeInTheDocument();
    });

    // Advance to Step 5: Read aloud -> Skip -> Step 6: Pick words -> Confirm Mastery -> Assessment -> Report
    fireEvent.click(screen.getByRole("button", { name: /^Next$/i }));
    await waitFor(() => expect(screen.getByText(/Read aloud/i)).toBeInTheDocument());
    fireEvent.click(screen.getByRole("button", { name: /^Skip$/i }));

    await waitFor(() => {
      expect(screen.getByTestId("vocab-pick-words-root")).toBeInTheDocument();
      expect(screen.getByRole("button", { name: /Practice these words \(0\)/i })).toBeEnabled();
    });

    // Clicking Practice these words (0) opens mastery confirmation; clicking No returns without resetting
    fireEvent.click(screen.getByRole("button", { name: /Practice these words \(0\)/i }));
    await waitFor(() => {
      expect(screen.getByTestId("vocab-pick-mastered-modal")).toBeInTheDocument();
    });
    fireEvent.click(screen.getByTestId("vocab-pick-mastered-no"));
    expect(screen.queryByTestId("vocab-pick-mastered-modal")).not.toBeInTheDocument();
    expect(screen.getByTestId("vocab-pick-words-root")).toBeInTheDocument();

    // Clicking Practice these words (0) -> Yes opens Final Vocabulary Assessment
    fireEvent.click(screen.getByRole("button", { name: /Practice these words \(0\)/i }));
    fireEvent.click(await screen.findByTestId("vocab-pick-mastered-yes"));

    await waitFor(() => {
      expect(screen.getByTestId("vocab-assessment-root")).toBeInTheDocument();
    });
    for (let q = 0; q < 10; q += 1) {
      const finishBtn = screen.queryByRole("button", { name: /^Finish assessment$/i });
      fireEvent.click(screen.getByTestId("vocab-assess-option-0"));
      if (finishBtn) {
        fireEvent.click(finishBtn);
        break;
      }
      fireEvent.click(screen.getByRole("button", { name: /^Next$/i }));
    }

    await waitFor(() => {
      expect(screen.getByText(/TODAY'S SESSION/i)).toBeInTheDocument();
      expect(screen.getByText("3 words")).toBeInTheDocument();
    });
    expect(screen.queryByText(/Reading Coverage:/i)).not.toBeInTheDocument();

    // Click Done -> returns to Level Progress with 4/50 passed (1 known + 3 learned) and 46 remaining
    fireEvent.click(screen.getByRole("button", { name: /^Done$/i }));
    await waitFor(() => {
      expect(screen.getByText("A1 — Beginner")).toBeInTheDocument();
      expect(screen.getByText("Already known (1)")).toBeInTheDocument();
      expect(screen.getByText("Learned here (3)")).toBeInTheDocument();
      expect(screen.getByText("46")).toBeInTheDocument();
    });

    // Verify persistence across unmount/remount
    const snap = await localSimpleStore.getVocabStageState();
    expect(snap.knownByLevel["A1"]).toHaveLength(1);
    expect(snap.completedByLevel["A1"]).toHaveLength(3);
    expect(snap.activeRun).toBeNull();
    expect(snap.reports.length).toBeGreaterThanOrEqual(1);

    const savedWords = await localSimpleStore.listMyWords();
    expect(savedWords.some((w) => w.word === "above")).toBe(true);

    // Ensure VocabStageReport builds cleanly for future checks
    const { run, reading } = createVocabStageRun(snap, getNextEligibleAssignment(snap, "A1", 2));
    expect(run.entryIds).not.toContain(OXFORD_A1_FIRST_50[0]!.id);
    expect(run.entryIds).not.toContain(OXFORD_A1_FIRST_50[1]!.id);
    expect(run.entryIds).not.toContain(OXFORD_A1_FIRST_50[2]!.id);
    expect(run.entryIds).not.toContain(OXFORD_A1_FIRST_50[3]!.id);
    expect(buildVocabStageReport(run, reading).readingCoveragePct).toBe(100);
  });

  it("supports Stages controls: fullscreen shell isolation, speed popover, Aa popover, Pause/Resume overlay, Restart confirm, and Writing A slide transition", async () => {
    const baseSlice = createDefaultVocabStageSlice();
    const seededSlice = {
      ...baseSlice,
      placementDoneByLevel: { ...baseSlice.placementDoneByLevel, A1: true },
    };
    const plan = getNextEligibleAssignment(seededSlice, "A1", 3);
    const { nextSlice } = createVocabStageRun(seededSlice, plan, 5);
    await localSimpleStore.saveVocabStageState({
      ...nextSlice,
      placementDoneByLevel: { ...nextSlice.placementDoneByLevel, A1: true },
    });

    const { unmount } = render(<WordsHubPage />);

    // Level Grid -> A1 -> Level Progress -> Resume Session
    expect(getVocabFullscreenActive()).toBe(false);
    fireEvent.click(await screen.findByRole("button", { name: /A1 — Beginner/i }));
    fireEvent.click(await screen.findByRole("button", { name: /Resume Session/i }));

    await waitFor(() => {
      expect(getVocabFullscreenActive()).toBe(true);
      expect(screen.getByTestId("vocab-speed-button")).toBeInTheDocument();
      expect(
        screen.getByRole("button", { name: /(Enter|Exit) full ?screen/i }),
      ).toBeInTheDocument();
    });

    // 1. Speed popover opens and selects preset
    fireEvent.click(screen.getByTestId("vocab-speed-button"));
    const popover = await screen.findByTestId("vocab-speed-popover");
    expect(popover).toBeInTheDocument();
    fireEvent.click(screen.getByRole("radio", { name: "1.25x" }));
    expect(screen.getByTestId("vocab-speed-button")).toHaveTextContent("1.25x");

    // 2. Pause opens modal overlay with Resume/Exit & Resume closes it
    fireEvent.click(screen.getByRole("button", { name: /^Pause$/i }));
    await waitFor(() => {
      expect(screen.getByRole("dialog", { name: /Session paused/i })).toBeInTheDocument();
    });
    const resumeButtons = screen.getAllByRole("button", { name: /^Resume$/i });
    fireEvent.click(resumeButtons[resumeButtons.length - 1]!);
    await waitFor(() => {
      expect(screen.queryByRole("dialog", { name: /Session paused/i })).not.toBeInTheDocument();
    });

    // 3. Advance to Word 2 then test Restart step resets back to Word 1
    fireEvent.click(screen.getByRole("button", { name: /^Next$/i }));
    await waitFor(() => expect(screen.getAllByText(/word 2 of 3/i).length).toBeGreaterThan(0));
    fireEvent.click(screen.getByRole("button", { name: /^Restart$/i }));
    await waitFor(() => {
      expect(screen.getByRole("button", { name: /Restart this step/i })).toBeInTheDocument();
      expect(screen.getByRole("button", { name: /Restart session/i })).toBeInTheDocument();
    });
    fireEvent.click(screen.getByRole("button", { name: /Restart this step/i }));
    await waitFor(() => expect(screen.getAllByText(/word 1 of 3/i).length).toBeGreaterThan(0));

    // 4. Advance through Words -> Reading and check Aa text-size popover
    fireEvent.click(screen.getByRole("button", { name: /^Next$/i }));
    fireEvent.click(screen.getByRole("button", { name: /^Next$/i }));
    fireEvent.click(screen.getByRole("button", { name: /^Finish$/i }));

    const aaBtn = await screen.findByTestId("pick-words-aa-button");
    fireEvent.click(aaBtn);
    expect(await screen.findByRole("dialog", { name: "Text size" })).toBeInTheDocument();

    // 5. Advance to Writing A and verify outgoing slide transition renders cleanly when clicking Next
    fireEvent.click(screen.getByRole("button", { name: /^Next$/i }));
    await waitFor(() => expect(screen.getByTestId("vocab-writing-a-root")).toBeInTheDocument());
    fireEvent.click(screen.getByRole("button", { name: /^Next$/i }));
    await waitFor(() => {
      expect(screen.getByText(/Sentence 2 of/i)).toBeInTheDocument();
      expect(screen.getByTestId("vocab-writing-a-outgoing")).toBeInTheDocument();
    });

    unmount();
    expect(getVocabFullscreenActive()).toBe(false);
  });
});

import { act } from "@testing-library/react";
import { afterEach } from "vitest";
import { VocabStepWords } from "@/components/simple/vocab-stage/VocabStepWords";
import { VocabStepWritingA } from "@/components/simple/vocab-stage/VocabStepWritingA";
import { VocabStepSpeaking } from "@/components/simple/vocab-stage/VocabStepSpeaking";
import { VocabStepReading } from "@/components/simple/vocab-stage/VocabStepReading";
import { VocabStepPickWords } from "@/components/simple/vocab-stage/VocabStepPickWords";
import { VocabStepAssessment } from "@/components/simple/vocab-stage/VocabStepAssessment";
import {
  SessionWorkspaceProvider,
  createSessionFooterStore,
} from "@/components/simple/SessionWorkspaceContext";
import { StageFooter } from "@/components/simple/stage/StageFooter";
import { useSessionTimerController } from "@/lib/simple/session-timer";
import { audioManager } from "@/lib/simple/audio/audio-manager";
import * as readingRecorderMod from "@/lib/simple/reading-recorder";
import type { PhraseSpeaker } from "@/lib/simple/phrase-speaker";

describe("1:1 Stages Replication inside Words Components", () => {
  afterEach(() => {
    cleanup();
    vi.useRealTimers();
    vi.restoreAllMocks();
  });

  const sampleEntries = OXFORD_A1_FIRST_50.slice(1, 4); // about, above, across
  const sampleReading = buildConnectedReadingForEntries(sampleEntries);
  const sampleSentences = splitReadingIntoSentences(sampleReading);

  it("VocabStepWords: audio click, double-click & touch double-tap Arabic toggles, Say it halos & SVG outline, and outside exit", async () => {
    const speakSpy = vi.spyOn(audioManager, "speakText").mockImplementation(() => {});
    const onUpdateStudy = vi.fn();

    const { rerender } = render(
      <VocabStepWords
        entries={sampleEntries}
        currentWordIdx={1} // 'above'
        studyById={{}}
        lang="en"
        audioSpeed={1}
        showArabic={true}
        onUpdateStudy={onUpdateStudy}
      />,
    );

    const bigWord = screen.getByTestId("vocab-words-big-word");
    const ex0 = screen.getByTestId("vocab-words-example-0");
    const ex1 = screen.getByTestId("vocab-words-example-1");

    // 1. Single-click plays word audio & records listened
    fireEvent.click(bigWord, { detail: 1 });
    expect(speakSpy).toHaveBeenCalledWith(sampleEntries[1]!.word, 1);
    expect(onUpdateStudy).toHaveBeenCalledWith(sampleEntries[1]!.id, { listened: true });

    // 2. Double-click toggles Arabic item beside collocations
    expect(screen.queryByTestId("vocab-words-word-arabic")).not.toBeInTheDocument();
    fireEvent.doubleClick(bigWord);
    expect(screen.getByTestId("vocab-words-word-arabic")).toHaveTextContent(
      sampleEntries[1]!.arabicTranslation,
    );

    // Touch double-tap toggles it off cleanly (jsdom lacks native PointerEvent.pointerType unless set on event)
    const dispatchTouchPointerUp = (el: Element) => {
      const ev = new MouseEvent("pointerup", { bubbles: true, cancelable: true });
      Object.defineProperty(ev, "pointerType", { value: "touch" });
      fireEvent(el, ev);
    };
    dispatchTouchPointerUp(bigWord);
    dispatchTouchPointerUp(bigWord);
    expect(screen.queryByTestId("vocab-words-word-arabic")).not.toBeInTheDocument();

    // 3. Double-clicking sentence 0 swaps only sentence 0 to Arabic
    fireEvent.doubleClick(ex0);
    expect(ex0.querySelector('[lang="ar"]')).toHaveTextContent(sampleEntries[1]!.examples[0]!.ar);
    expect(ex1.querySelector('[lang="ar"]')).toBeNull();

    // Turning header AR off resets revealed Arabic
    rerender(
      <VocabStepWords
        entries={sampleEntries}
        currentWordIdx={1}
        studyById={{}}
        lang="en"
        audioSpeed={1}
        showArabic={false}
        onUpdateStudy={onUpdateStudy}
      />,
    );
    expect(ex0.querySelector('[lang="ar"]')).toBeNull();

    // 4. Say it enters choosing mode with halos, target click opens SVG outline, outside press exits
    fireEvent.click(screen.getByRole("button", { name: "Say it" }));
    expect(bigWord).toHaveAttribute("data-halo", "visible");
    expect(ex0).toHaveAttribute("data-halo", "visible");

    fireEvent.click(bigWord);
    expect(bigWord).toHaveAttribute("data-selected", "true");
    expect(screen.getByTestId("vocab-words-speaking-outline")).toBeInTheDocument();
    expect(
      screen.getByTestId("vocab-words-speaking-outline").querySelector("svg path"),
    ).toBeInTheDocument();

    fireEvent.pointerDown(document.body);
    await waitFor(() => {
      expect(bigWord).toHaveAttribute("data-halo", "hidden");
    });
  });

  it("VocabStepWritingA: cover slot, phrase clip, outgoing slide transition, double-tap/long-press word selection & AR card", async () => {
    vi.useFakeTimers();
    const fakeSpeaker: PhraseSpeaker = {
      speak: vi.fn(),
      cancel: vi.fn(),
      destroy: vi.fn(),
    };
    const onJumpSentence = vi.fn();

    const { rerender } = render(
      <VocabStepWritingA
        cefr="A1"
        reading={sampleReading}
        entries={sampleEntries}
        sentences={sampleSentences}
        sentenceIdx={0}
        completedSentenceIds={new Set()}
        lang="en"
        showArabicHelp={false}
        phraseSpeaker={fakeSpeaker}
        onJumpSentence={onJumpSentence}
        onCompleteSentence={vi.fn()}
        onAdvanceSentence={vi.fn()}
      />,
    );

    expect(screen.getByTestId("write-cover-slot")).toBeInTheDocument();
    expect(screen.getByTestId("write-phrase-clip")).toHaveClass("lg:h-[460px]", "lg:-mb-[70px]");

    // ArrowDown and wheel trigger onJumpSentence(1)
    fireEvent.keyDown(window, { key: "ArrowDown" });
    expect(onJumpSentence).toHaveBeenCalledWith(1);

    fireEvent.wheel(screen.getByTestId("vocab-writing-a-root"), { deltaY: 60 });
    expect(onJumpSentence).toHaveBeenCalledTimes(2);

    // Rerender at sentenceIdx=1 -> triggers outgoing slide animation layer
    rerender(
      <VocabStepWritingA
        cefr="A1"
        reading={sampleReading}
        entries={sampleEntries}
        sentences={sampleSentences}
        sentenceIdx={1}
        completedSentenceIds={new Set()}
        lang="en"
        showArabicHelp={false}
        phraseSpeaker={fakeSpeaker}
        onJumpSentence={onJumpSentence}
        onCompleteSentence={vi.fn()}
        onAdvanceSentence={vi.fn()}
      />,
    );
    expect(screen.getByTestId("vocab-writing-a-outgoing")).toHaveClass("dh-write-outgoing");
    act(() => {
      vi.advanceTimersByTime(500);
    });
    expect(screen.queryByTestId("vocab-writing-a-outgoing")).not.toBeInTheDocument();

    // Double-tap word selects it; second double-tap opens floating .dh-write-ar-card; Escape closes
    const wordEl = screen
      .getByTestId("vocab-writing-a-active")
      .querySelector('[data-write-word-idx="0"]') as HTMLElement;
    expect(wordEl).toBeTruthy();

    fireEvent.pointerDown(wordEl, { pointerType: "mouse", button: 0, clientX: 20, clientY: 20 });
    fireEvent.pointerUp(wordEl, { pointerType: "mouse", button: 0, clientX: 20, clientY: 20 });
    fireEvent.pointerDown(wordEl, { pointerType: "mouse", button: 0, clientX: 20, clientY: 20 });
    fireEvent.pointerUp(wordEl, { pointerType: "mouse", button: 0, clientX: 20, clientY: 20 });
    expect(wordEl).toHaveAttribute("data-selected", "true");

    fireEvent.pointerDown(wordEl, { pointerType: "mouse", button: 0, clientX: 20, clientY: 20 });
    fireEvent.pointerUp(wordEl, { pointerType: "mouse", button: 0, clientX: 20, clientY: 20 });
    fireEvent.pointerDown(wordEl, { pointerType: "mouse", button: 0, clientX: 20, clientY: 20 });
    fireEvent.pointerUp(wordEl, { pointerType: "mouse", button: 0, clientX: 20, clientY: 20 });
    const arCard = screen.getByTestId("vocab-writing-a-translation-card");
    expect(arCard).toHaveClass("dh-write-ar-card");

    fireEvent.keyDown(window, { key: "Escape" });
    expect(screen.queryByTestId("vocab-writing-a-translation-card")).not.toBeInTheDocument();
    expect(wordEl).toHaveAttribute("data-selected", "false");

    // 400ms touch long-press selects tapped word (via touchStart fallback in jsdom)
    fireEvent.touchStart(wordEl, { touches: [{ clientX: 25, clientY: 25 }] });
    act(() => {
      vi.advanceTimersByTime(410);
    });
    expect(wordEl).toHaveAttribute("data-selected", "true");
    fireEvent.touchEnd(wordEl, { changedTouches: [{ clientX: 25, clientY: 25 }] });
  });

  it("VocabStepSpeaking: StageStep6Read DOM parity, disabled mic fallback, full recording -> success -> choice Keep/Redo lifecycle", async () => {
    // 1. Mic unavailable disables main circle
    const checkMicSpy = vi
      .spyOn(readingRecorderMod, "checkMicAvailability")
      .mockResolvedValue({ available: false, permission: "denied" });
    vi.spyOn(readingRecorderMod, "getReadingHistory").mockResolvedValue([]);

    const { unmount } = render(
      <VocabStepSpeaking
        reading={sampleReading}
        entries={sampleEntries}
        attempts={[]}
        lang="en"
        audioSpeed={1}
        onSaveAttempt={vi.fn()}
        onDecision={vi.fn()}
      />,
    );

    const disabledCircle = screen.getByTestId("vocab-speaking-record-circle");
    await waitFor(() => {
      expect(disabledCircle).toBeDisabled();
      expect(disabledCircle).toHaveClass("opacity-40");
    });
    unmount();

    // 2. Active mic recording -> Enter stop -> success -> choice -> Keep & Escape
    checkMicSpy.mockResolvedValue({ available: true, permission: "granted" });
    const fullStoryText = sampleReading.paragraphs.map((p) => p.text).join(" ");
    const fakeAttempt: readingRecorderMod.ReadingAttempt = {
      storyId: sampleReading.cacheKey,
      startedAt: new Date().toISOString(),
      durationMs: 9000,
      audioBlob: null,
      transcript: fullStoryText,
      wordEvents: [],
    };
    const fakeRecorder: readingRecorderMod.ReadingRecorder = {
      start: vi.fn().mockResolvedValue(true),
      stop: vi.fn().mockResolvedValue(fakeAttempt),
      pause: vi.fn(),
      resume: vi.fn(),
      dispose: vi.fn(),
      isRecording: vi.fn().mockReturnValue(true),
      isPaused: vi.fn().mockReturnValue(false),
      getElapsedMs: vi.fn().mockReturnValue(9000),
    };
    vi.spyOn(readingRecorderMod, "createReadingRecorder").mockReturnValue(fakeRecorder);
    vi.spyOn(readingRecorderMod, "evaluateReadingAttempt").mockReturnValue({
      ok: true,
      wpm: 120,
      recognizedRatio: 1,
      storyWordCount: fullStoryText.split(/\s+/).length,
      minRequiredDurationMs: 5000,
      durationOk: true,
      transcriptOk: true,
    });
    vi.spyOn(readingRecorderMod, "saveSuccessfulReadingAttempt").mockResolvedValue({
      id: "hist-1",
      storyId: sampleReading.cacheKey,
      startedAt: fakeAttempt.startedAt,
      durationMs: fakeAttempt.durationMs,
      wordCount: fullStoryText.split(/\s+/).length,
      wpm: 120,
      recognizedRatio: 1,
      transcript: fullStoryText,
      audioBlob: null,
    });

    const onSaveAttempt = vi.fn();
    const onDecision = vi.fn();
    const onChangeTextSizeLevel = vi.fn();

    const { rerender } = render(
      <VocabStepSpeaking
        reading={sampleReading}
        entries={sampleEntries}
        attempts={[]}
        lang="en"
        audioSpeed={1}
        textSizeLevel={2}
        onChangeTextSizeLevel={onChangeTextSizeLevel}
        onSaveAttempt={onSaveAttempt}
        onDecision={onDecision}
      />,
    );

    expect(screen.getByTestId("vocab-speaking-text-surface")).toHaveClass("dh-read-scroll-zone");
    expect(screen.getByTestId("vocab-speaking-gradient")).toHaveClass("dh-read-gradient");

    // Ctrl++ text resize shortcut
    fireEvent.keyDown(window, { key: "+", ctrlKey: true });
    expect(onChangeTextSizeLevel).toHaveBeenCalledWith(3);

    // Start recording
    await waitFor(() => expect(screen.getByTestId("vocab-speaking-record-circle")).toBeEnabled());
    fireEvent.click(screen.getByTestId("vocab-speaking-record-circle"));

    await waitFor(() => {
      expect(screen.getByTestId("vocab-speaking-root")).toHaveAttribute(
        "data-circle-state",
        "recording",
      );
    });
    expect(screen.getByTestId("vocab-speaking-pulse-ring-1")).toHaveClass("dh-read-pulse-ring");
    expect(screen.getByTestId("vocab-speaking-timer-pill")).toHaveAttribute(
      "data-timer-state",
      "recording",
    );

    // Enter stops recording -> transitions to success
    fireEvent.keyDown(window, { key: "Enter" });
    await waitFor(() => {
      expect(onSaveAttempt).toHaveBeenCalledTimes(1);
      expect(screen.getByTestId("vocab-speaking-root")).toHaveAttribute(
        "data-circle-state",
        "success",
      );
    });
    expect(screen.getByTestId("vocab-speaking-icon-check")).toBeInTheDocument();
    expect(screen.getByTestId("vocab-speaking-timer-pill")).toHaveAttribute(
      "data-timer-state",
      "success",
    );

    // Rerender with the saved attempt (mirroring VocabStageWorkspace state update)
    const savedAttempt = onSaveAttempt.mock.calls[0]![0];
    rerender(
      <VocabStepSpeaking
        reading={sampleReading}
        entries={sampleEntries}
        attempts={[savedAttempt]}
        lang="en"
        audioSpeed={1}
        textSizeLevel={2}
        onChangeTextSizeLevel={onChangeTextSizeLevel}
        onSaveAttempt={onSaveAttempt}
        onDecision={onDecision}
      />,
    );

    // Clicking success circle opens Keep / Redo choice circles
    fireEvent.click(screen.getByTestId("vocab-speaking-record-circle"));
    expect(screen.getByTestId("vocab-speaking-choice-circles")).toBeInTheDocument();
    expect(screen.getByTestId("vocab-speaking-choice-keep")).toBeInTheDocument();
    expect(screen.getByTestId("vocab-speaking-choice-redo")).toBeInTheDocument();

    fireEvent.click(screen.getByTestId("vocab-speaking-choice-keep"));
    expect(onDecision).toHaveBeenCalledWith(savedAttempt.attemptId, "kept");
  });

  it("VocabStepReading: 1:1 StageStep6Read layout with zero mic/recording controls and in-place AR paragraph swap", () => {
    const onChangeTextSizeLevel = vi.fn();
    const { rerender } = render(
      <VocabStepReading
        reading={sampleReading}
        entries={sampleEntries}
        lang="en"
        textSizeLevel={2}
        showArabicHelp={false}
        onChangeTextSizeLevel={onChangeTextSizeLevel}
      />,
    );

    const root = screen.getByTestId("vocab-reading-root");
    expect(screen.getByTestId("vocab-reading-text-surface")).toHaveClass("dh-read-scroll-zone");
    expect(root.querySelector(".dh-pick-column")).toBeInTheDocument();
    expect(root.querySelectorAll("[data-pick-para]").length).toBe(sampleReading.paragraphs.length);
    expect(screen.getByTestId("vocab-reading-gradient")).toHaveClass("dh-read-gradient");

    // Strict zero-mic check: no record circle, pulse rings, timer pill, or buttons
    expect(screen.queryByTestId("vocab-speaking-record-circle")).not.toBeInTheDocument();
    expect(screen.queryByTestId("vocab-speaking-timer-pill")).not.toBeInTheDocument();
    expect(root.querySelector(".dh-read-pulse-ring")).toBeNull();
    expect(root.querySelectorAll("button").length).toBe(0);

    fireEvent.keyDown(window, { key: "-", ctrlKey: true });
    expect(onChangeTextSizeLevel).toHaveBeenCalledWith(1);

    rerender(
      <VocabStepReading
        reading={sampleReading}
        entries={sampleEntries}
        lang="en"
        textSizeLevel={2}
        showArabicHelp={true}
        onChangeTextSizeLevel={onChangeTextSizeLevel}
      />,
    );
    const firstPara = root.querySelector('[data-pick-para="0"]');
    expect(firstPara).toHaveAttribute("dir", "rtl");
    expect(firstPara).toHaveAttribute("lang", "ar");
    expect(firstPara).toHaveTextContent(sampleReading.paragraphs[0]!.arabic);
  });

  it("Vocab Words replicated components leave 0 active timers and 0 leaked listeners after unmount", async () => {
    const origWinAdd = window.addEventListener.bind(window);
    const origWinRemove = window.removeEventListener.bind(window);
    const origDocAdd = document.addEventListener.bind(document);
    const origDocRemove = document.removeEventListener.bind(document);

    const listeners: Array<{
      target: string;
      type: string;
      listener: EventListenerOrEventListenerObject;
    }> = [];
    vi.spyOn(window, "addEventListener").mockImplementation((type, listener, opts) => {
      if (listener) listeners.push({ target: "window", type, listener });
      return origWinAdd(type, listener, opts);
    });
    vi.spyOn(window, "removeEventListener").mockImplementation((type, listener, opts) => {
      const idx = listeners.findIndex(
        (l) => l.target === "window" && l.type === type && l.listener === listener,
      );
      if (idx >= 0) listeners.splice(idx, 1);
      return origWinRemove(type, listener, opts);
    });
    vi.spyOn(document, "addEventListener").mockImplementation((type, listener, opts) => {
      if (listener) listeners.push({ target: "document", type, listener });
      return origDocAdd(type, listener, opts);
    });
    vi.spyOn(document, "removeEventListener").mockImplementation((type, listener, opts) => {
      const idx = listeners.findIndex(
        (l) => l.target === "document" && l.type === type && l.listener === listener,
      );
      if (idx >= 0) listeners.splice(idx, 1);
      return origDocRemove(type, listener, opts);
    });
    vi.spyOn(readingRecorderMod, "checkMicAvailability").mockResolvedValue({
      available: false,
      permission: "denied",
    });
    vi.spyOn(readingRecorderMod, "getReadingHistory").mockResolvedValue([]);

    vi.useFakeTimers();

    const mountAndVerifyCleanup = async (name: string, ui: React.ReactNode) => {
      listeners.length = 0;
      const view = render(ui);
      await act(async () => {
        vi.advanceTimersByTime(50);
      });
      view.unmount();
      expect(vi.getTimerCount(), `${name} leaked timers`).toBe(0);
      expect(
        listeners.map((l) => `${l.target}:${l.type}`),
        `${name} leaked listeners`,
      ).toEqual([]);
    };

    await mountAndVerifyCleanup(
      "VocabStepWords",
      <VocabStepWords
        entries={sampleEntries}
        currentWordIdx={0}
        studyById={{}}
        lang="en"
        audioSpeed={1}
        onUpdateStudy={vi.fn()}
      />,
    );
    await mountAndVerifyCleanup(
      "VocabStepWritingA",
      <VocabStepWritingA
        cefr="A1"
        reading={sampleReading}
        entries={sampleEntries}
        sentences={sampleSentences}
        sentenceIdx={0}
        completedSentenceIds={new Set()}
        lang="en"
        showArabicHelp={false}
        onCompleteSentence={vi.fn()}
        onAdvanceSentence={vi.fn()}
      />,
    );
    await mountAndVerifyCleanup(
      "VocabStepSpeaking",
      <VocabStepSpeaking
        reading={sampleReading}
        entries={sampleEntries}
        attempts={[]}
        lang="en"
        audioSpeed={1}
        onSaveAttempt={vi.fn()}
        onDecision={vi.fn()}
      />,
    );
    await mountAndVerifyCleanup(
      "VocabStepReading",
      <VocabStepReading
        reading={sampleReading}
        entries={sampleEntries}
        lang="en"
        showArabicHelp={false}
      />,
    );
    await mountAndVerifyCleanup(
      "VocabStepPickWords",
      <VocabStepPickWords
        reading={sampleReading}
        selectedWords={[]}
        practicedWordsSet={new Set(["above", "across"])}
        haloActive={true}
        lang="en"
        audioSpeed={1}
        generationDelayMs={0}
        onToggleHalo={vi.fn()}
        onChangeSelectedWords={vi.fn()}
        onChangeTextSizeLevel={vi.fn()}
        onBackStep={vi.fn()}
        onStartRoundWithWords={vi.fn()}
        onConfirmMastered={vi.fn()}
      />,
    );
    await mountAndVerifyCleanup(
      "VocabStepAssessment",
      <VocabStepAssessment
        items={buildVocabAssessmentItems(sampleEntries)}
        answers={{}}
        lang="en"
        audioSpeed={1}
        showArabicHelp={false}
        onSelectAnswer={vi.fn()}
        onBackStep={vi.fn()}
        onFinishAssessment={vi.fn()}
      />,
    );
  });
});

function PickWordsFooterHarness({
  initialWords = [],
  practiced = new Set<string>(["above", "across"]),
  onStartRound = vi.fn(),
  onConfirmMastered = vi.fn(),
}: {
  initialWords?: string[];
  practiced?: ReadonlySet<string>;
  onStartRound?: (words: string[]) => Promise<void> | void;
  onConfirmMastered?: () => void;
}) {
  const [selectedWords, setSelectedWords] = useState<string[]>(initialWords);
  const [haloActive, setHaloActive] = useState(false);
  const footerStore = useMemo(() => createSessionFooterStore(), []);
  const ctxVal = useMemo(() => ({ setFooterState: footerStore.setFooterState }), [footerStore]);
  const timerController = useSessionTimerController(600, 0);
  const sampleEntries = OXFORD_A1_FIRST_50.slice(1, 4);
  const sampleReading = buildConnectedReadingForEntries(sampleEntries);

  return (
    <SessionWorkspaceProvider value={ctxVal}>
      <VocabStepPickWords
        reading={sampleReading}
        selectedWords={selectedWords}
        practicedWordsSet={practiced}
        haloActive={haloActive}
        lang="en"
        audioSpeed={1}
        generationDelayMs={0}
        onToggleHalo={() => setHaloActive((v) => !v)}
        onChangeSelectedWords={setSelectedWords}
        onChangeTextSizeLevel={vi.fn()}
        onBackStep={vi.fn()}
        onStartRoundWithWords={onStartRound}
        onConfirmMastered={onConfirmMastered}
      />
      <StageFooter footerStore={footerStore} timerController={timerController} uiLang="en" />
    </SessionWorkspaceProvider>
  );
}

describe("Words Pick Words Training Cycle & Assessment", () => {
  beforeEach(async () => {
    cleanup();
    await localSimpleStore.resetAll();
  });

  afterEach(() => {
    cleanup();
    vi.restoreAllMocks();
  });

  it("buildPickWordsCustomReading weaves every selected word multiple times cleanly and produces distinct rounds", () => {
    const entries = OXFORD_A1_FIRST_50.slice(0, 6);
    const round2 = buildPickWordsCustomReading({
      selectedWords: ["morning", "notebook", "sam"],
      entries,
      cefr: "A1",
      roundNumber: 2,
      previousPassageTexts: [],
    });

    const full2 = round2.paragraphs
      .map((p) => p.text)
      .join(" ")
      .toLowerCase();
    expect(full2.match(/\bmorning\b/g)?.length ?? 0).toBeGreaterThanOrEqual(2);
    expect(full2.match(/\bnotebook\b/g)?.length ?? 0).toBeGreaterThanOrEqual(2);
    expect(full2.match(/\bsam\b/g)?.length ?? 0).toBeGreaterThanOrEqual(2);

    const round3 = buildPickWordsCustomReading({
      selectedWords: ["morning", "notebook", "sam"],
      entries,
      cefr: "A1",
      roundNumber: 3,
      previousPassageTexts: [round2.paragraphs.map((p) => p.text).join(" ")],
    });
    const full3 = round3.paragraphs
      .map((p) => p.text)
      .join(" ")
      .toLowerCase();
    expect(full3).not.toBe(full2);
  });

  it("VocabStepPickWords: W halo is visual guide only, supports free selection, generating modal, and mastery dialog", async () => {
    const onStartRound = vi.fn();
    const onConfirmMastered = vi.fn();

    render(
      <PickWordsFooterHarness onStartRound={onStartRound} onConfirmMastered={onConfirmMastered} />,
    );

    const wBtn = screen.getByTestId("vocab-pick-w-button");
    expect(wBtn).toHaveAttribute("data-active", "false");
    expect(wBtn).toHaveAttribute("aria-pressed", "false");

    // 1. Toggling W activates halo ONLY on practiced words and never auto-selects them
    fireEvent.click(wBtn);
    expect(wBtn).toHaveAttribute("data-active", "true");
    const root = screen.getByTestId("vocab-pick-words-root");
    const haloWords = root.querySelectorAll('[data-practiced-halo="true"]');
    expect(haloWords.length).toBeGreaterThan(0);
    haloWords.forEach((btn) => {
      expect(btn).toHaveAttribute("data-selected", "false");
    });

    // 2. Non-practiced word (e.g., "tariq") does not have halo, yet can still be clicked and selected freely
    const nonHaloWord = root.querySelector('[data-word-clean="tariq"]') as HTMLElement | null;
    expect(nonHaloWord).not.toBeNull();
    expect(nonHaloWord).toHaveAttribute("data-practiced-halo", "false");
    fireEvent.click(nonHaloWord!);
    expect(nonHaloWord).toHaveAttribute("data-selected", "true");
    expect(screen.getByText(/1 selected/i)).toBeInTheDocument();
    expect(screen.getByRole("button", { name: /Practice these words \(1\)/i })).toBeEnabled();

    // 3. Clicking Practice these words (1) calls onStartRoundWithWords
    fireEvent.click(screen.getByRole("button", { name: /Practice these words \(1\)/i }));
    await waitFor(() => {
      expect(onStartRound).toHaveBeenCalledWith(["tariq"]);
    });

    // 4. Deselecting returns to 0 -> Practice these words (0) stays enabled and opens mastery dialog
    fireEvent.click(nonHaloWord!);
    expect(screen.getByText(/0 selected/i)).toBeInTheDocument();
    fireEvent.click(screen.getByRole("button", { name: /Practice these words \(0\)/i }));
    expect(await screen.findByTestId("vocab-pick-mastered-modal")).toBeInTheDocument();
    fireEvent.click(screen.getByTestId("vocab-pick-mastered-yes"));
    expect(onConfirmMastered).toHaveBeenCalledTimes(1);
  });

  it("completes full Pick Words round loop inside WordsHubPage with persistence across unmount/remount", async () => {
    const baseSlice = createDefaultVocabStageSlice();
    const seededSlice = {
      ...baseSlice,
      placementDoneByLevel: { ...baseSlice.placementDoneByLevel, A1: true },
    };
    const plan = getNextEligibleAssignment(seededSlice, "A1", 3);
    const { run: initialRun, nextSlice } = createVocabStageRun(seededSlice, plan, 5);
    const round1PickRun = {
      ...initialRun,
      currentStep: "pick_words" as const,
      speakingCompleted: true,
      sessionPracticedWords: Array.from(getSessionPracticedWordSet(initialRun, plan.entries)),
    };
    await localSimpleStore.saveVocabStageState({
      ...nextSlice,
      placementDoneByLevel: { ...nextSlice.placementDoneByLevel, A1: true },
      activeRun: round1PickRun,
    });

    const firstRender = render(<WordsHubPage />);
    fireEvent.click(await screen.findByRole("button", { name: /A1 — Beginner/i }));
    fireEvent.click(await screen.findByRole("button", { name: /Resume Session/i }));

    await waitFor(() => {
      expect(screen.getByTestId("vocab-pick-words-root")).toBeInTheDocument();
    });

    // Select two words from the passage and start Round 2
    const root = screen.getByTestId("vocab-pick-words-root");
    const doorBtn = root.querySelector('[data-word-clean="door"]') as HTMLElement;
    const tariqBtn = root.querySelector('[data-word-clean="tariq"]') as HTMLElement;
    fireEvent.click(doorBtn);
    fireEvent.click(tariqBtn);
    expect(screen.getByRole("button", { name: /Practice these words \(2\)/i })).toBeEnabled();

    fireEvent.click(screen.getByRole("button", { name: /Practice these words \(2\)/i }));
    expect(await screen.findByTestId("vocab-pick-generating-modal")).toBeInTheDocument();

    // Wait for Round 2 Reading step (skips step 'words') with generated passage & refresh persistence
    await waitFor(
      () => {
        expect(screen.getByTestId("vocab-reading-root")).toBeInTheDocument();
        expect(screen.getByText(/Read · Round 2/i)).toBeInTheDocument();
      },
      { timeout: 2500 },
    );

    const readingText =
      screen.getByTestId("vocab-reading-text-surface").textContent?.toLowerCase() ?? "";
    expect(readingText.match(/\bdoor\b/g)?.length ?? 0).toBeGreaterThanOrEqual(2);
    expect(readingText.match(/\btariq\b/g)?.length ?? 0).toBeGreaterThanOrEqual(2);

    // Unmount and remount to confirm Round 2 passage persists on resume
    firstRender.unmount();
    render(<WordsHubPage />);
    fireEvent.click(await screen.findByRole("button", { name: /A1 — Beginner/i }));
    fireEvent.click(await screen.findByRole("button", { name: /Resume Session/i }));
    await waitFor(() => {
      expect(screen.getByTestId("vocab-reading-root")).toBeInTheDocument();
      expect(screen.getByText(/Read · Round 2/i)).toBeInTheDocument();
    });

    // Step through Round 2 Reading -> Writing A -> Writing B -> Speaking -> back to Pick words Round 2
    fireEvent.click(screen.getByRole("button", { name: /^Next$/i }));
    await waitFor(() => expect(screen.getByTestId("vocab-writing-a-root")).toBeInTheDocument());
    const statText = screen.getByText(/Sentence 1 of (\d+)/i).textContent ?? "";
    const totalRound2Sentences = Number(statText.match(/of (\d+)/)?.[1] ?? "1");
    for (let s = 0; s < totalRound2Sentences; s += 1) {
      fireEvent.click(screen.getByRole("button", { name: /^Next$/i }));
    }
    await waitFor(() => {
      expect(screen.getByText(/Write a short paragraph using these words/i)).toBeInTheDocument();
      expect(screen.getByRole("button", { name: "door" })).toBeInTheDocument();
      expect(screen.getByRole("button", { name: "tariq" })).toBeInTheDocument();
    });
    fireEvent.click(screen.getByRole("button", { name: /^Next$/i }));
    await waitFor(() => expect(screen.getByTestId("vocab-speaking-root")).toBeInTheDocument());
    fireEvent.click(screen.getByRole("button", { name: /^Skip$/i }));

    await waitFor(() => {
      expect(screen.getByTestId("vocab-pick-words-root")).toBeInTheDocument();
      expect(screen.getByText(/Pick words · Round 2/i)).toBeInTheDocument();
      expect(screen.getByText(/0 selected/i)).toBeInTheDocument();
    });

    // Enable W halo on Round 2: newly practiced 'door' and 'tariq' glow with halos
    fireEvent.click(screen.getByTestId("vocab-pick-w-button"));
    const r2Root = screen.getByTestId("vocab-pick-words-root");
    expect(r2Root.querySelector('[data-word-clean="door"]')).toHaveAttribute(
      "data-practiced-halo",
      "true",
    );
    expect(r2Root.querySelector('[data-word-clean="tariq"]')).toHaveAttribute(
      "data-practiced-halo",
      "true",
    );
  });

  it("gradeVocabAssessment grades independently and tracks wrong entry IDs", () => {
    const entries = OXFORD_A1_FIRST_50.slice(1, 5);
    const items = buildVocabAssessmentItems(entries);
    expect(items.length).toBeGreaterThanOrEqual(4);
    const answers: Record<string, number> = {};
    items.forEach((item, idx) => {
      answers[item.id] =
        idx === 0 ? (item.correctIndex + 1) % item.options.length : item.correctIndex;
    });
    const graded = gradeVocabAssessment(items, answers);
    expect(graded.totalCount).toBe(items.length);
    expect(graded.correctCount).toBe(items.length - 1);
    expect(graded.wrongEntryIds).toContain(items[0]!.entryId);
  });
});
