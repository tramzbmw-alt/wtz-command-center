const STORAGE_KEY = "wtz-history";
const MAX_ENTRIES = 200;

export interface HistoryEntry {
  id: string;
  timestamp: number;
  mode: "claude" | "chatgpt" | "compare" | "collaborate";
  prompt: string;
  model: string;
  claudeText?: string;
  chatgptText?: string;
  collaborateSynthesis?: string;
}

export function getEntries(): HistoryEntry[] {
  if (typeof window === "undefined") return [];
  try {
    return JSON.parse(localStorage.getItem(STORAGE_KEY) ?? "[]");
  } catch {
    return [];
  }
}

export function addEntry(entry: Omit<HistoryEntry, "id" | "timestamp">): HistoryEntry {
  const full: HistoryEntry = {
    id: crypto.randomUUID(),
    timestamp: Date.now(),
    ...entry,
  };
  const updated = [full, ...getEntries()].slice(0, MAX_ENTRIES);
  localStorage.setItem(STORAGE_KEY, JSON.stringify(updated));
  return full;
}

export function deleteEntry(id: string): HistoryEntry[] {
  const updated = getEntries().filter((e) => e.id !== id);
  localStorage.setItem(STORAGE_KEY, JSON.stringify(updated));
  return updated;
}

export function clearEntries(): void {
  localStorage.removeItem(STORAGE_KEY);
}
