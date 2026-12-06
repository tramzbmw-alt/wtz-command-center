import { NextRequest, NextResponse } from "next/server";
import { WTZ_DEFAULT_SYSTEM } from "@/lib/systemPrompts";
import { fetchMcpContext } from "@/lib/mcpTools";
import { ALLOWED_CLAUDE_MODELS, CLAUDE_DEFAULT_MODEL } from "@/lib/models";

type ContentBlock = { type: string; text?: string };

export async function POST(req: NextRequest) {
  const { prompt, systemPrompt, model } = await req.json();

  if (!prompt || typeof prompt !== "string") {
    return NextResponse.json({ error: "Missing prompt" }, { status: 400 });
  }

  const mcpContext = await fetchMcpContext(prompt);
  const baseSystem = systemPrompt
    ? `${WTZ_DEFAULT_SYSTEM}\n\n${systemPrompt}`
    : WTZ_DEFAULT_SYSTEM;
  const finalSystem = mcpContext ? `${baseSystem}\n\n${mcpContext}` : baseSystem;

  const apiKey = process.env.ANTHROPIC_API_KEY;
  if (!apiKey || apiKey === "your_key_here") {
    return NextResponse.json(
      { error: "ANTHROPIC_API_KEY is not configured — replace the placeholder in .env.local" },
      { status: 500 }
    );
  }

  const anthropicRes = await fetch("https://api.anthropic.com/v1/messages", {
    method: "POST",
    headers: {
      "Content-Type": "application/json",
      "x-api-key": apiKey,
      "anthropic-version": "2023-06-01",
    },
    body: JSON.stringify({
      model: ALLOWED_CLAUDE_MODELS.includes(model) ? model : CLAUDE_DEFAULT_MODEL,
      max_tokens: 4096,
      system: finalSystem,
      tools: [{ type: "web_search_20250305", name: "web_search", max_uses: 5 }],
      messages: [{ role: "user", content: prompt }],
    }),
  });

  if (!anthropicRes.ok) {
    const errBody = await anthropicRes.json().catch(() => ({}));
    const errMsg: string = errBody?.error?.message ?? `Anthropic API error ${anthropicRes.status}`;
    if (errMsg.toLowerCase().includes("web search")) {
      return NextResponse.json(
        { error: "Web search is not enabled for your organization. Go to Anthropic Console → Privacy Settings and enable web search, then retry." },
        { status: anthropicRes.status }
      );
    }
    return NextResponse.json({ error: errMsg }, { status: anthropicRes.status });
  }

  const data = await anthropicRes.json();
  // Join all text blocks in order; skip tool_use / search_result blocks.
  const text: string = (data.content ?? [])
    .filter((b: ContentBlock) => b.type === "text")
    .map((b: ContentBlock) => b.text ?? "")
    .join("\n\n");

  if (!text) {
    const types = (data.content ?? []).map((b: ContentBlock) => b.type).join(", ");
    return NextResponse.json(
      { error: `Anthropic returned no text content (block types: ${types || "none"})` },
      { status: 502 }
    );
  }

  const finalText = data.stop_reason === "max_tokens"
    ? text + "\n\n[Response reached the length limit]"
    : text;

  return NextResponse.json({ text: finalText, usage: data.usage });
}
