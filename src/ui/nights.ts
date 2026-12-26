// What a night is called, by the clock of the one who reads.
import { HOUR, MIN, type Night } from '../core/outlook.ts';

// Two kinds of time. What is forecast is told to the quarter of an hour, since the
// forecast knows no better. What is stamped on a file keeps the minute the file states.
export const minute = (t: number) => Math.round(t / MIN) * MIN;
export const quarter = (t: number) => Math.round(t / (15 * MIN)) * 15 * MIN;
/** Less than half an hour is told as one time, not as a range. */
export const brief = (from: number, to: number) => Math.min(to - from, quarter(to) - quarter(from)) < 30 * MIN;

/** Dates and clocks are written as the reader's own locale writes them, where it is in the language of the page. */
export const localeOf = (page: { code: string; locale: string }, reader: string) => (reader.split('-')[0] === page.code ? reader : page.locale);

/** 'tonight', the end of a night after four in the 'morning', or by its 'day'. */
export type Word = 'tonight' | 'morning' | 'day';
/** Hour and date at the place, for any moment. */
export type Clock = (t: number) => { hour: number; date: string };

/**
 * A moment of the day a night is named after. It starts at sunset, in summer as
 * late as after midnight, or at noon where the Sun does not rise.
 */
export const evening = (n: Pick<Night, 'start' | 'end'>) => (n.end - n.start > 20 * HOUR ? n.start + 6 * HOUR : n.start - 2 * HOUR);

/**
 * Before four in the morning "tonight" is the night going on, and the coming one
 * goes by its day. From four on the night that ends today is "this morning" and
 * the coming one is "tonight", so today is never called by the name of its day.
 * In polar night the coming one begins before noon. Its start does not tell it
 * apart, since outlook() moves the start of a night going on to an hour ago.
 */
export function word(n: Pick<Night, 'start' | 'end'>, now: number, clock: Clock): Word {
  const { hour, date } = clock(now);
  if (n.start <= now) return hour >= 4 && clock(n.end).date === date ? 'morning' : 'tonight';
  if (hour < 4) return clock(n.start).date === date && clock(n.start).hour < 6 ? 'tonight' : 'day';
  return clock(evening(n)).date === date ? 'tonight' : 'day';
}
