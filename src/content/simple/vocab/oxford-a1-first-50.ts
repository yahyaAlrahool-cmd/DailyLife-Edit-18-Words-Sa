import type {
  OxfordVocabularyEntry,
  VocabCefrLevel,
  VocabGroupSize,
} from "@/lib/simple/vocab-stage/schemas";
import { OXFORD_A1_ENTRIES_1_25 } from "@/content/simple/vocab/oxford-a1-entries-1-25";
import { OXFORD_A1_ENTRIES_26_50 } from "@/content/simple/vocab/oxford-a1-entries-26-50";

export const OXFORD_A1_FIRST_50: readonly OxfordVocabularyEntry[] = [
  ...OXFORD_A1_ENTRIES_1_25,
  ...OXFORD_A1_ENTRIES_26_50,
];

export const VOCAB_GROUP_SIZES: readonly VocabGroupSize[] = [10, 20, 30, 40, 50];

export interface CurriculumLevelMeta {
  cefr: VocabCefrLevel;
  titleEn: string;
  titleAr: string;
  descriptionEn: string;
  descriptionAr: string;
  totalEntriesReady: number;
  active: boolean;
}

export const CURRICULUM_LEVELS_META: readonly CurriculumLevelMeta[] = [
  {
    cefr: "A1",
    titleEn: "A1 Foundation — First 50 Oxford Words",
    titleAr: "المستوى التأسيسي A1 — أول 50 كلمة من أكسفورد",
    descriptionEn:
      "Core everyday words from a, an through awesome with connected reading, writing A & B, and reading aloud.",
    descriptionAr:
      "أهم الكلمات التأسيسية من a, an حتى awesome مع نص قراءة مترابط وتمرينَي كتابة وقراءة صوتية.",
    totalEntriesReady: OXFORD_A1_FIRST_50.length,
    active: true,
  },
  {
    cefr: "A2",
    titleEn: "A2 Elementary — Next Stage",
    titleAr: "المستوى الابتدائي A2 — المرحلة التالية",
    descriptionEn: "Planned next Oxford A2 modules after completing A1.",
    descriptionAr: "وحدات أكسفورد A2 المخطط لها بعد إتمام المستوى A1.",
    totalEntriesReady: 0,
    active: false,
  },
  {
    cefr: "B1",
    titleEn: "B1 Intermediate — Next Stage",
    titleAr: "المستوى المتوسط B1 — المرحلة التالية",
    descriptionEn: "Planned Oxford B1 modules.",
    descriptionAr: "وحدات أكسفورد B1 المخطط لها.",
    totalEntriesReady: 0,
    active: false,
  },
  {
    cefr: "B2",
    titleEn: "B2 Upper-Intermediate — Next Stage",
    titleAr: "المستوى فوق المتوسط B2 — المرحلة التالية",
    descriptionEn: "Planned Oxford B2 modules.",
    descriptionAr: "وحدات أكسفورد B2 المخطط لها.",
    totalEntriesReady: 0,
    active: false,
  },
];

export function getOxfordA1EntriesByIds(ids: readonly string[]): OxfordVocabularyEntry[] {
  const byId = new Map(OXFORD_A1_FIRST_50.map((e) => [e.id, e]));
  const result: OxfordVocabularyEntry[] = [];
  for (const id of ids) {
    const found = byId.get(id);
    if (found) result.push(found);
  }
  return result;
}

export function getOxfordA1EntryById(id: string): OxfordVocabularyEntry | null {
  return OXFORD_A1_FIRST_50.find((e) => e.id === id) ?? null;
}
