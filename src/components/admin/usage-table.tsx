import { useFormatter, useTranslations } from "next-intl";

import { TOKEN_PRICES } from "@/lib/ai/models";
import type { Database } from "@/lib/supabase/database.types";

type UsageRow = Database["public"]["Functions"]["usage_report"]["Returns"][number];

const KINDS = ["chat", "notes", "ocr", "summary", "embedding", "voice"] as const;
const PROVIDER_NAMES: Record<string, string> = { "gemini-live": "Gemini Live", elevenlabs: "ElevenLabs", mock: "Demo" };

/** What the last 30 days cost, for comparing with the price of a credit. */
export function UsageTable({ rows }: { rows: UsageRow[] }) {
  const t = useTranslations("admin");
  const format = useFormatter();
  if (rows.length === 0) return <p className="text-muted-foreground">{t("usageEmpty")}</p>;

  // Many small amounts are fractions of a cent.
  const money = (usd: number) =>
    format.number(usd, { style: "currency", currency: "USD", maximumFractionDigits: usd > 0 && usd < 1 ? 4 : 2 });
  const calls = rows.filter((row) => row.kind === "voice");
  const callCount = calls.reduce((sum, row) => sum + row.events, 0);

  return (
    <>
      <table className="w-full border-y text-left">
        <thead className="text-sm text-muted-foreground">
          <tr className="border-b">
            <th scope="col" className="py-2.5 pr-3 font-medium">
              {t("kind")}
            </th>
            <th scope="col" className="py-2.5 pr-3 font-medium">
              {t("amountUsed")}
            </th>
            <th scope="col" className="py-2.5 text-right font-medium">
              {t("cost")}
            </th>
          </tr>
        </thead>
        <tbody>
          {rows.map((row) => (
            <tr key={`${row.kind}-${row.provider}-${row.model}`} className="border-b align-top">
              <th scope="row" className="py-3 pr-3 font-medium">
                {t(`kind_${KINDS.find((kind) => kind === row.kind) ?? "chat"}`)}
                <span className="block text-sm font-normal break-words text-muted-foreground">
                  {row.model || (PROVIDER_NAMES[row.provider] ?? row.provider)}
                </span>
              </th>
              <td className="py-3 pr-3 tabular-nums">
                {row.kind === "voice" ? (
                  <>
                    {t("calls", { count: row.events, minutes: Math.round(row.voice_seconds / 60) })}
                    {row.audio_in_seconds + row.audio_out_seconds > 0 ? (
                      <span className="block text-sm text-muted-foreground">
                        {t("audio", { in: Math.round(row.audio_in_seconds / 60), out: Math.round(row.audio_out_seconds / 60) })}
                      </span>
                    ) : null}
                  </>
                ) : row.output_tokens > 0
                  ? t("tokens", { input: row.input_tokens, output: row.output_tokens })
                  : t("tokensIn", { input: row.input_tokens })}
              </td>
              <td className="py-3 text-right whitespace-nowrap tabular-nums">
                {row.model && row.provider !== "mock" && !(row.model in TOKEN_PRICES) ? (
                  <span className="text-redpen">{t("noPrice")}</span>
                ) : (
                  money(row.est_cost_usd)
                )}
              </td>
            </tr>
          ))}
        </tbody>
        <tfoot>
          <tr>
            <th scope="row" colSpan={2} className="py-3 font-semibold">
              {t("total")}
            </th>
            <td className="py-3 text-right font-semibold whitespace-nowrap tabular-nums">
              {money(rows.reduce((sum, row) => sum + row.est_cost_usd, 0))}
            </td>
          </tr>
        </tfoot>
      </table>
      {callCount > 0 ? (
        <p className="mt-4">{t("perCall", { cost: money(calls.reduce((sum, row) => sum + row.est_cost_usd, 0) / callCount) })}</p>
      ) : null}
      <p className="mt-2 text-sm leading-relaxed text-muted-foreground">{t("usageNote")}</p>
    </>
  );
}
