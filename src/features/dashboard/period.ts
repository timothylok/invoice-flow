import { addDays } from "@/lib/dates";

export const PERIODS = ["fy", "last_fy", "month", "last12", "all"] as const;
export type Period = (typeof PERIODS)[number];
export const DEFAULT_PERIOD: Period = "fy";

export type ResolvedPeriod = { period: Period; from: string | null; to: string | null; label: string };

const MONTHS = ["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"];
const pad = (n: number) => String(n).padStart(2, "0");
const lastDayOfMonth = (y: number, m: number) => addDays(`${m === 12 ? y + 1 : y}-${pad(m === 12 ? 1 : m + 1)}-01`, -1);

export function parsePeriod(v: string | undefined): Period {
  return (PERIODS as readonly string[]).includes(v ?? "") ? (v as Period) : DEFAULT_PERIOD;
}

/**
 * Turns a period choice into inclusive ISO date bounds, relative to today's NZ date.
 * NZ financial year = 1 April to 31 March, named by the year it ends in ("FY 2027" = Apr 2026 to Mar 2027).
 * Rolling periods end on the last day of the current month so invoices dated later this month still count.
 */
export function resolvePeriod(period: Period, today: string): ResolvedPeriod {
  const y = Number(today.slice(0, 4));
  const m = Number(today.slice(5, 7));
  switch (period) {
    case "fy":
    case "last_fy": {
      const startYear = (m >= 4 ? y : y - 1) - (period === "last_fy" ? 1 : 0);
      return {
        period,
        from: `${startYear}-04-01`,
        to: `${startYear + 1}-03-31`,
        label: `${period === "fy" ? "This" : "Last"} financial year (1 Apr ${startYear} – 31 Mar ${startYear + 1})`,
      };
    }
    case "month":
      return { period, from: `${y}-${pad(m)}-01`, to: lastDayOfMonth(y, m), label: `This month (${MONTHS[m - 1]} ${y})` };
    case "last12": {
      const startMonth = m === 12 ? 1 : m + 1;
      const startYear = m === 12 ? y : y - 1;
      return { period, from: `${startYear}-${pad(startMonth)}-01`, to: lastDayOfMonth(y, m), label: `Last 12 months (${MONTHS[startMonth - 1]} ${startYear} – ${MONTHS[m - 1]} ${y})` };
    }
    case "all":
      return { period, from: null, to: null, label: "All time" };
  }
}

export const PERIOD_OPTIONS: Record<Period, string> = {
  fy: "This financial year",
  last_fy: "Last financial year",
  month: "This month",
  last12: "Last 12 months",
  all: "All time",
};
