import { fromError, ok } from "@/lib/api/response";
import { withAuth } from "@/lib/api/with-auth";
import { parsePeriod, resolvePeriod } from "@/features/dashboard/period";
import { nzToday } from "@/lib/dates";
import { getDashboardMetrics } from "@/services/dashboard-service";

/** GET /api/v1/dashboard?period=fy|last_fy|month|last12|all */
export const GET = withAuth(async (request, { supabase }) => {
  const period = resolvePeriod(parsePeriod(new URL(request.url).searchParams.get("period") ?? undefined), nzToday());
  try {
    return ok(await getDashboardMetrics(supabase, period), { meta: { period: period.period, from: period.from, to: period.to, label: period.label, as_of: nzToday() } });
  } catch (e) {
    return fromError(e);
  }
});
