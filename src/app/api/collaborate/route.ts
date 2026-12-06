import { NextRequest, NextResponse } from "next/server";
import { WTZ_DEFAULT_SYSTEM, WTZ_SYNTHESIS_PROMPT } from "@/lib/systemPrompts";
import { ALLOWED_CLAUDE_MODELS, CLAUDE_DEFAULT_MODEL } from "@/lib/models";

type ContentBlock = { type: string; text?: string };

const SYSTEM = `${WTZ_DEFAULT_SYSTEM}\n\n${WTZ_SYNTHESIS_PROMPT}`;

export async function POST(req: NextRequest) {
  const { prompt, claudeResponse, chatgptResponse, model } = await req.json();

  if (!prompt || !claudeResponse || !chatgptResponse) {
    return NextResponse.json({ error: "Missing required fields" }, { status: 400 });
  }

  const apiKey = process.env.ANTHROPIC_API_KEY;
  if (!apiKey || apiKey === "your_key_here") {
    return NextResponse.json(
      { error: "ANTHROPIC_API_KEY is not configured" },
      { status: 500 }
    );
  }

  const userMessage = `User question: ${prompt}

Claude's response:
${claudeResponse}

ChatGPT's response:
${chatgptResponse}`;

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
      system: SYSTEM,
      tools: [{ type: "web_search_20250305", name: "web_search", max_uses: 5 }],
      messages: [{ role: "user", content: userMessage }],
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

  // Extract <takeaways>[...]</takeaways> and the synthesis before it
  const takeawaysMatch = text.match(/<takeaways>([\s\S]*?)<\/takeaways>/);
  let takeaways: string[] = [];
  let synthesis = text;

  if (takeawaysMatch) {
    try {
      takeaways = JSON.parse(takeawaysMatch[1].trim());
    } catch {
      takeaways = [];
    }
    synthesis = text.replace(/<takeaways>[\s\S]*?<\/takeaways>/, "").trim();
  }

  if (data.stop_reason === "max_tokens") {
    synthesis = synthesis + "\n\n[Response reached the length limit]";
  }

  return NextResponse.json({ synthesis, takeaways });
}
