import { throwDb } from "./errors";
import type { Db } from "./types";
import type { ResolvedPeriod } from "@/features/dashboard/period";

export type DashboardMetrics = {
  invoiced_minor: number;
  invoiced_count: number;
  received_minor: number;
  outstanding_minor: number;
  outstanding_count: number;
  overdue_minor: number;
  overdue_count: number;
};

/** Period-bound: invoiced, received. As-of-today: outstanding, overdue (see the SQL function). */
export async function getDashboardMetrics(db: Db, period: ResolvedPeriod): Promise<DashboardMetrics> {
  const { data, error } = await db.rpc("dashboard_metrics", { p_from: period.from ?? undefined, p_to: period.to ?? undefined });
  throwDb(error);
  const r = data?.[0];
  return {
    invoiced_minor: Number(r?.invoiced_minor ?? 0),
    invoiced_count: Number(r?.invoiced_count ?? 0),
    received_minor: Number(r?.received_minor ?? 0),
    outstanding_minor: Number(r?.outstanding_minor ?? 0),
    outstanding_count: Number(r?.outstanding_count ?? 0),
    overdue_minor: Number(r?.overdue_minor ?? 0),
    overdue_count: Number(r?.overdue_count ?? 0),
  };
}
