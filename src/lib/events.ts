/**
 * Whether an event is still to come or under way. Event times are written
 * without a zone and mean the association's time (Berlin). An event without
 * an end lasts until midnight.
 */
export function isUpcoming(
  { startDate, endDate }: { startDate: string; endDate?: string },
  now = new Date(),
): boolean {
  const end = endDate?.includes("T")
    ? endDate
    : `${(endDate ?? startDate).slice(0, 10)}T24:00`;
  const berlin = now
    .toLocaleString("sv-SE", { timeZone: "Europe/Berlin" })
    .replace(" ", "T");
  return berlin < end;
}
