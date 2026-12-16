/**
 * Christmas Edition season window: the edition is seasonal, not
 * a year-round wedding pitch on professional surfaces. Visible
 * Nov 15 – Jan 15 (the planning window couples actually use);
 * the Winter Arch design itself stays selectable all year.
 */
export function winterEditionInSeason(now: Date = new Date()): boolean {
  const m = now.getMonth() + 1;
  const d = now.getDate();
  return (m === 11 && d >= 15) || m === 12 || (m === 1 && d <= 15);
}
