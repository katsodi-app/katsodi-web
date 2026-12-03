/**
 * Time in rooms as people say it: minutes under an hour ("45 мин", "45 min"),
 * then hours with at most one decimal ("1,5 ч", "1.5 hr"), from the
 * browser's own unit names.
 */
export function formatDuration(minutes: number, locale: string): string {
  const whole = Math.max(0, Math.round(minutes));
  if (whole < 60)
    return new Intl.NumberFormat(locale, {
      style: "unit",
      unit: "minute",
      unitDisplay: "short",
    }).format(whole);
  return new Intl.NumberFormat(locale, {
    style: "unit",
    unit: "hour",
    unitDisplay: "short",
    maximumFractionDigits: whole < 600 ? 1 : 0,
  }).format(whole / 60);
}
