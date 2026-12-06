export const CLAUDE_DEFAULT_MODEL = "claude-sonnet-5-5";

export const CLAUDE_MODELS = [
  { value: "claude-sonnet-5-5", label: "Sonnet 5.5", sub: "Default · Balanced" },
  { value: "claude-opus-5-5",   label: "Opus 5.5",   sub: "Most capable" },
  { value: "claude-haiku-5-5",  label: "Haiku 5.5",  sub: "Fastest · Lightweight" },
  { value: "claude-fable-5-2",  label: "Fable 5.2",  sub: "Creative · Storytelling" },
] as const;

export const ALLOWED_CLAUDE_MODELS: readonly string[] = CLAUDE_MODELS.map((m) => m.value);
