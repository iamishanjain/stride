import { toLocalDateString } from '../../database/utils/databaseUtils';

export type HeatCell = { date: string; meters: number; /** 0 = nothing, 1 to 4 = from light to heavy. */ level: 0 | 1 | 2 | 3 | 4; inFuture: boolean };

const addDays = (date: Date, days: number) => new Date(date.getFullYear(), date.getMonth(), date.getDate() + days);

/**
 * A GitHub-style grid: `weeks` columns of seven days, Monday first, ending with the week that contains `today`.
 * Built with calendar arithmetic (never +24 h), so daylight-saving changes and year boundaries cannot shift a day.
 * Levels are relative to the busiest day shown, so a light year still has contrast.
 */
export function buildHeatmap(distanceByDate: Record<string, number>, today: Date, weeks = 53): { columns: HeatCell[][]; max: number } {
  const todayString = toLocalDateString(addDays(today, 0).getTime());
  const monday = addDays(today, -((today.getDay() + 6) % 7));
  const start = addDays(monday, -(weeks - 1) * 7);
  const values = Object.values(distanceByDate).filter((v) => v > 0);
  const max = values.length ? Math.max(...values) : 0;
  const columns: HeatCell[][] = [];
  for (let w = 0; w < weeks; w += 1) {
    const column: HeatCell[] = [];
    for (let d = 0; d < 7; d += 1) {
      const date = toLocalDateString(addDays(start, w * 7 + d).getTime());
      const meters = distanceByDate[date] ?? 0;
      const level = meters <= 0 || max <= 0 ? 0 : (Math.min(4, Math.max(1, Math.ceil((meters / max) * 4))) as 1 | 2 | 3 | 4);
      column.push({ date, meters, level, inFuture: date > todayString });
    }
    columns.push(column);
  }
  return { columns, max };
}

/** First and last date of the grid, to query exactly that range. */
export function heatmapRange(today: Date, weeks = 53): { start: string; end: string } {
  const monday = addDays(today, -((today.getDay() + 6) % 7));
  return { start: toLocalDateString(addDays(monday, -(weeks - 1) * 7).getTime()), end: toLocalDateString(addDays(monday, 6).getTime()) };
}
