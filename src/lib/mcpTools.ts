import { callTool } from "./mcpClient";

const TOOL_MAP: Array<{
  keywords: string[];
  tool: string;
  label: string;
  args?: Record<string, unknown>;
  project: "selah" | "weetramz";
}> = [
  // ── Selah House ──────────────────────────────────────────────────────────
  {
    keywords: ["stays", "upcoming", "selah"],
    tool: "selah_get_upcoming_stays",
    label: "Upcoming Stays",
    project: "selah",
  },
  {
    keywords: ["booking", "bookings", "reservations", "reservation"],
    tool: "selah_get_booking_requests",
    label: "Booking Requests",
    project: "selah",
  },
  {
    keywords: ["availability", "available", "calendar"],
    tool: "selah_check_availability",
    label: "Availability",
    project: "selah",
  },
  {
    keywords: ["maintenance"],
    tool: "selah_get_open_maintenance",
    label: "Open Maintenance",
    project: "selah",
  },

  // ── WeeTramz ─────────────────────────────────────────────────────────────
  {
    keywords: ["trip", "trips", "distance", "miles", "how long", "drive time", "duration", "how far", "speed", "route time"],
    tool: "wtz_get_trip_stats",
    label: "WeeTramz Trip Stats",
    project: "weetramz",
  },
  {
    keywords: ["route", "routes", "active route", "schedule", "pickup time", "drop off time"],
    tool: "wtz_get_active_routes",
    label: "Active Routes",
    project: "weetramz",
  },
  {
    keywords: ["shuttle", "airport", "shuttle available", "shuttle booking"],
    tool: "wtz_check_shuttle_availability",
    label: "Shuttle Availability",
    project: "weetramz",
  },
  {
    keywords: ["price", "pricing", "fare", "cost", "rate", "rates", "zone", "hill zone", "how much"],
    tool: "wtz_get_pricing",
    label: "WeeTramz Pricing",
    project: "weetramz",
  },
  {
    keywords: ["quote", "quotes", "quote request", "estimate"],
    tool: "wtz_get_recent_quotes",
    label: "Recent Quotes",
    project: "weetramz",
  },
  {
    keywords: ["revenue", "how much did we make", "how much have we made", "earnings", "income", "what did we make", "total revenue", "monthly revenue", "january revenue", "february revenue", "march revenue", "april revenue", "may revenue", "june revenue", "july revenue", "august revenue", "september revenue", "october revenue", "november revenue", "december revenue", "first quarter", "second quarter", "third quarter", "fourth quarter", "q1", "q2", "q3", "q4", "year to date", "ytd"],
    tool: "weetramz_get_monthly_revenue",
    label: "WeeTramz Revenue",
    project: "weetramz",
  },
];

function wrapRevenueSection(text: string): string {
  try {
    const jsonStart = text.lastIndexOf("{");
    if (jsonStart === -1) return text;
    const data = JSON.parse(text.slice(jsonStart));
    const { source, month, total_expected, total_paid, total_outstanding } = data;
    if (!source || !month) return text;

    const fmt = (n: number) => "$" + Number(n).toLocaleString("en-US");
    let annotation: string;
    if (source === "live_ledger") {
      annotation =
        `[Revenue 2 — live ledger for ${month}. ` +
        `This data is live-computed from revenue_ledger — it is NOT a projection or manual estimate. ` +
        `Expected: ${fmt(total_expected)}, Paid: ${fmt(total_paid)}, Outstanding: ${fmt(total_outstanding)}]`;
    } else {
      annotation =
        `[Revenue 2 — manual summary for ${month}. ` +
        `This is a historical record from revenue_monthly_summary. ` +
        `Expected: ${fmt(total_expected)}, Paid: ${fmt(total_paid)}, Outstanding: ${fmt(total_outstanding)}]`;
    }
    return `${annotation}\n\n${text}`;
  } catch {
    return text;
  }
}

export async function fetchMcpContext(prompt: string): Promise<string> {
  if (!process.env.MCP_SERVER_URL || !process.env.WTZ_MCP_TOKEN) return "";

  const lower = prompt.toLowerCase();
  const toCall = TOOL_MAP.filter(({ keywords }) =>
    keywords.some((kw) => lower.includes(kw))
  );

  if (toCall.length === 0) return "";

  const results = await Promise.allSettled(
    toCall.map(async ({ tool, label, args }) => {
      const result = await callTool(tool, args ?? {});
      const text = result.content
        ?.filter((c) => c.type === "text")
        .map((c) => c.text ?? "")
        .join("\n")
        .trim();
      return { label, tool, text };
    })
  );

  const selahSections = results
    .filter(
      (r, i): r is PromiseFulfilledResult<{ label: string; tool: string; text: string }> =>
        r.status === "fulfilled" && !!r.value.text && toCall[i].project === "selah"
    )
    .map(({ value }) => `### ${value.label}\n${value.text}`);

  const wtzSections = results
    .filter(
      (r, i): r is PromiseFulfilledResult<{ label: string; tool: string; text: string }> =>
        r.status === "fulfilled" && !!r.value.text && toCall[i].project === "weetramz"
    )
    .map(({ value }) => {
      const body =
        value.tool === "weetramz_get_monthly_revenue"
          ? wrapRevenueSection(value.text)
          : value.text;
      return `### ${value.label}\n${body}`;
    });

  const parts: string[] = [];
  if (selahSections.length > 0) parts.push(`## Live Data from Selah House\n\n${selahSections.join("\n\n")}`);
  if (wtzSections.length > 0) parts.push(`## Live Data from WeeTramz\n\n${wtzSections.join("\n\n")}`);

  return parts.join("\n\n");
}
