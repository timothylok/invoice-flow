import { DELIVERY_LABEL, type DeliveryKind } from "@/lib/email/delivery";
import type { EmailEvent } from "@/services/send-service";

const LABEL: Record<string, string> = {
  accepted: "Accepted by email service",
  failed: "Not sent",
  requested: "In progress",
};

const when = (iso: string) =>
  new Intl.DateTimeFormat("en-NZ", { timeZone: "Pacific/Auckland", dateStyle: "medium", timeStyle: "short" }).format(new Date(iso));

const BAD: DeliveryKind[] = ["bounced", "complained"];

export function EmailHistory({ events }: { events: Pick<EmailEvent, "id" | "recipient_email" | "status" | "created_at" | "error_message" | "delivery">[] }) {
  return (
    <section aria-label="Email history" className="text-sm">
      <h2 className="mb-2 font-medium">Email history</h2>
      {events.length === 0 ? (
        <p className="text-muted-foreground">Not emailed yet.</p>
      ) : (
        <ul className="divide-y overflow-hidden rounded-2xl border bg-card">
          {events.map((e) => (
            <li key={e.id} className="px-4 py-3">
              <p className="break-all">{e.recipient_email}</p>
              <p className="text-muted-foreground">
                {LABEL[e.status] ?? e.status} · {when(e.created_at)}
              </p>
              {e.delivery ? (
                <p className={BAD.includes(e.delivery) ? "text-destructive" : "text-muted-foreground"}>{DELIVERY_LABEL[e.delivery]}</p>
              ) : null}
              {e.error_message ? <p className="text-destructive">{e.error_message}</p> : null}
            </li>
          ))}
        </ul>
      )}
    </section>
  );
}
