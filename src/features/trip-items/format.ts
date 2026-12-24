// Local times are stored as printed, so format them as UTC to show exactly that.
export const shortDay = new Intl.DateTimeFormat("en-GB", {
  weekday: "short",
  day: "numeric",
  month: "short",
  timeZone: "UTC",
});

export const dayOf = (local: string) => new Date(`${local.slice(0, 10)}T00:00:00Z`);

export function joined(parts: (string | null | false | undefined)[]): string {
  return parts.filter(Boolean).join(" · ");
}
