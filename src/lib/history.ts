const STORAGE_KEY = "wtz-history";
const MAX_ENTRIES = 200;

export interface HistoryEntry {
  id: string;
  timestamp: number;
  mode: "claude" | "chatgpt" | "compare" | "collaborate" | "wtz-data";
  prompt: string;
  model: string;
  starred?: boolean;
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
  const all = [full, ...getEntries()];
  const starred = all.filter((e) => e.starred);
  const unstarred = all.filter((e) => !e.starred).slice(0, Math.max(0, MAX_ENTRIES - starred.length));
  const updated = [...starred, ...unstarred].sort((a, b) => b.timestamp - a.timestamp);
  localStorage.setItem(STORAGE_KEY, JSON.stringify(updated));
  return full;
}

export function deleteEntry(id: string): HistoryEntry[] {
  const updated = getEntries().filter((e) => e.id !== id);
  localStorage.setItem(STORAGE_KEY, JSON.stringify(updated));
  return updated;
}

export function toggleStar(id: string): HistoryEntry[] {
  const updated = getEntries().map((e) => e.id === id ? { ...e, starred: !e.starred } : e);
  localStorage.setItem(STORAGE_KEY, JSON.stringify(updated));
  return updated;
}

export function clearEntries(): void {
  const starred = getEntries().filter((e) => e.starred);
  if (starred.length > 0) {
    localStorage.setItem(STORAGE_KEY, JSON.stringify(starred));
  } else {
    localStorage.removeItem(STORAGE_KEY);
  }
}
