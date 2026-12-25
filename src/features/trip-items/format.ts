// Local times are stored as printed, so format them as UTC to show exactly that.
export const shortDay = new Intl.DateTimeFormat("en-GB", {
  weekday: "short",
  day: "numeric",
  month: "short",
  timeZone: "UTC",
});

const dayAndMonth = new Intl.DateTimeFormat("en-GB", {
  day: "numeric",
  month: "short",
  timeZone: "UTC",
});

/** "14 Jun", for beside the name of the day. */
export const shortDate = (date: string) => dayAndMonth.format(dayOf(date));

export const dayOf = (local: string) => new Date(`${local.slice(0, 10)}T00:00:00Z`);

export function joined(parts: (string | null | false | undefined)[]): string {
  return parts.filter(Boolean).join(" · ");
}

export const capitalised = (text: string) => text.charAt(0).toUpperCase() + text.slice(1);
