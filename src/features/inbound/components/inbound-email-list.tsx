import { Tag } from "@/components/ui/tag";
import { emailKey } from "@/features/trip-live/keep-place";

import type { InboundEmail, InboundEmailStatus } from "../schema";

const receivedTime = new Intl.DateTimeFormat("en-GB", {
  day: "numeric",
  month: "short",
  hour: "2-digit",
  minute: "2-digit",
  timeZone: "Europe/London",
});

const STATUS_LABELS: Record<InboundEmailStatus, string> = {
  received: "Reading…",
  extracting: "Reading…",
  extracted: "Added",
  ignored: "No plans found",
  failed: "Couldn't read",
};

const isRead = (status: InboundEmailStatus) => status === "extracted" || status === "ignored";

/** Emails forwarded to the trip, newest first, with what extraction made of each. */
export function InboundEmailList({ emails }: { emails: InboundEmail[] }) {
  return (
    <section aria-labelledby="forwarded-emails" className="mb-9">
      <h2 id="forwarded-emails" className="m-0 mb-3 text-[22px]">
        Forwarded emails
      </h2>
      {emails.length === 0 ? (
        <p className="m-0 rounded-3xl border-2 border-dashed border-accent-600 px-5 py-4 text-[16px]">
          Nothing yet. Forward a booking confirmation to your address and it shows up here.
        </p>
      ) : (
        <ul className="m-0 list-none overflow-hidden rounded-3xl border-2 border-neutral-300 p-0">
          {emails.map((email) => (
            <li
              key={email.id}
              data-live={emailKey(email.id)}
              className="flex flex-col gap-0.5 border-b border-neutral-300 px-4 py-3 last:border-b-0 sm:flex-row sm:items-baseline sm:gap-4"
            >
              <div className="min-w-0 flex-1">
                <p className="m-0 truncate text-[16px] font-bold">
                  {email.subject ?? "(no subject)"}
                </p>
                <p className="m-0 truncate text-[14px] text-neutral-700">
                  {[email.addedBy && `Added by ${email.addedBy}`, email.fromName, email.fromAddress]
                    .filter(Boolean)
                    .join(" · ")}
                </p>
              </div>
              <div className="flex shrink-0 items-center gap-3">
                <Tag tone={email.status === "extracted" && !email.isIncomplete ? "soft" : "subtle"}>
                  {email.isIncomplete && isRead(email.status)
                    ? "Needs a look"
                    : STATUS_LABELS[email.status]}
                </Tag>
                <time dateTime={email.receivedAt} className="text-[14px] text-neutral-700">
                  {receivedTime.format(new Date(email.receivedAt))}
                </time>
              </div>
            </li>
          ))}
        </ul>
      )}
    </section>
  );
}
