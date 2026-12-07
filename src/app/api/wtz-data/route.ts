import { NextRequest, NextResponse } from "next/server";
import { WTZ_DATA_SYSTEM } from "@/lib/systemPrompts";
import { ALLOWED_CLAUDE_MODELS, CLAUDE_DEFAULT_MODEL } from "@/lib/models";

const WTZ_MCP_URL = "https://wtz-mcp.vercel.app/api/mcp";

// Read-only tools allowed in WTz Data mode
const ALLOWED_TOOLS = [
  "weetramz_get_monthly_revenue",
  "weetramz_get_ledger_entries",
  "weetramz_get_revenue_status",
  "selah_get_upcoming_stays",
  "selah_get_booking_requests",
  "selah_check_availability",
  "selah_get_open_maintenance",
];

type ContentBlock = {
  type: string;
  text?: string;
  name?: string;
  id?: string;
  tool_use_id?: string;
  server_name?: string;
  input?: Record<string, unknown>;
  content?: Array<{ type: string; text?: string }>;
  is_error?: boolean;
};

export interface ToolCallInfo {
  name: string;
  source: string | null;
}

export async function POST(req: NextRequest) {
  const { prompt, model } = await req.json();

  if (!prompt || typeof prompt !== "string") {
    return NextResponse.json({ error: "Missing prompt" }, { status: 400 });
  }

  const apiKey = process.env.ANTHROPIC_API_KEY;
  if (!apiKey || apiKey === "your_key_here") {
    return NextResponse.json(
      { error: "ANTHROPIC_API_KEY is not configured" },
      { status: 500 }
    );
  }

  const mcpToken = process.env.WTZ_MCP_TOKEN;
  if (!mcpToken) {
    return NextResponse.json(
      { error: "WTZ_MCP_TOKEN is not configured — add it to your environment variables" },
      { status: 500 }
    );
  }

  // Allowlist: disable all by default, enable only the read-only tools explicitly
  const configs: Record<string, { enabled: boolean }> = {};
  for (const name of ALLOWED_TOOLS) configs[name] = { enabled: true };

  const anthropicRes = await fetch("https://api.anthropic.com/v1/messages", {
    method: "POST",
    headers: {
      "Content-Type": "application/json",
      "x-api-key": apiKey,
      "anthropic-version": "2023-06-01",
      "anthropic-beta": "mcp-client-2025-11-20",
    },
    body: JSON.stringify({
      model: ALLOWED_CLAUDE_MODELS.includes(model) ? model : CLAUDE_DEFAULT_MODEL,
      max_tokens: 4096,
      system: WTZ_DATA_SYSTEM,
      mcp_servers: [
        {
          type: "url",
          url: WTZ_MCP_URL,
          name: "wtz-mcp",
          authorization_token: mcpToken, // never sent to browser — server-side only
        },
      ],
      tools: [
        {
          type: "mcp_toolset",
          mcp_server_name: "wtz-mcp",
          default_config: { enabled: false },
          configs,
        },
      ],
      messages: [{ role: "user", content: prompt }],
    }),
  });

  if (!anthropicRes.ok) {
    const errBody = await anthropicRes.json().catch(() => ({}));
    const errMsg: string = errBody?.error?.message ?? `Anthropic API error ${anthropicRes.status}`;
    return NextResponse.json({ error: errMsg }, { status: anthropicRes.status });
  }

  const data = await anthropicRes.json();
  const content: ContentBlock[] = data.content ?? [];

  // Collect text
  const text: string = content
    .filter((b) => b.type === "text")
    .map((b) => b.text ?? "")
    .join("\n\n");

  // Build id → tool name map from mcp_tool_use blocks
  const toolUseById: Record<string, string> = {};
  for (const b of content) {
    if (b.type === "mcp_tool_use" && b.id && b.name) {
      toolUseById[b.id] = b.name;
    }
  }

  // Match each mcp_tool_result to its tool use, extract source from JSON in result text
  const toolCalls: ToolCallInfo[] = [];
  for (const b of content) {
    if (b.type === "mcp_tool_result" && b.tool_use_id) {
      const toolName = toolUseById[b.tool_use_id];
      if (!toolName) continue;
      const resultText = (b.content ?? [])
        .filter((c) => c.type === "text")
        .map((c) => c.text ?? "")
        .join("");
      const sourceMatch = resultText.match(/"source"\s*:\s*"([^"]+)"/);
      toolCalls.push({ name: toolName, source: sourceMatch ? sourceMatch[1] : null });
    }
  }

  if (!text) {
    const types = content.map((b) => b.type).join(", ");
    return NextResponse.json(
      { error: `No text in response (block types: ${types || "none"})` },
      { status: 502 }
    );
  }

  const finalText = data.stop_reason === "max_tokens"
    ? text + "\n\n[Response reached the length limit]"
    : text;

  return NextResponse.json({ text: finalText, toolCalls, usage: data.usage });
}
