import { useSyncExternalStore } from "react";

let vocabFullscreenActive = false;
const listeners = new Set<() => void>();

export function setVocabFullscreenActive(active: boolean): void {
  if (vocabFullscreenActive === active) return;
  vocabFullscreenActive = active;
  listeners.forEach((cb) => cb());
}

function subscribe(listener: () => void): () => void {
  listeners.add(listener);
  return () => {
    listeners.delete(listener);
  };
}

function getSnapshot(): boolean {
  return vocabFullscreenActive;
}

function getServerSnapshot(): boolean {
  return false;
}

export function getVocabFullscreenActive(): boolean {
  return vocabFullscreenActive;
}

export function useVocabFullscreenActive(): boolean {
  return useSyncExternalStore(subscribe, getSnapshot, getServerSnapshot);
}
