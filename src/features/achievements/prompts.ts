export type PromptContext = {
  streak: number;
  earnedRecord: boolean;
  isFirstThisWeek: boolean;
};

const RECORD = ['New record. Nice work!', 'That one goes in the books.', 'You just beat your best!'];
const STREAK = ['Keep your streak alive.', 'Day after day. That is how it is done.', 'Streak on. See you tomorrow?'];
const WEEK = ['Strong start to the week.', 'First one of the week is in.', 'Week started right.'];
const DEFAULT = ['Way to go!', 'Another one done.', 'Nice and steady.', 'Good work out there.'];

const hash = (text: string) => {
  let h = 0;
  for (let i = 0; i < text.length; i += 1) h = (h * 31 + text.charCodeAt(i)) >>> 0;
  return h;
};

function pool(context: PromptContext): string[] {
  if (context.earnedRecord) return RECORD;
  if (context.streak >= 2) return STREAK;
  if (context.isFirstThisWeek) return WEEK;
  return DEFAULT;
}

/**
 * One friendly line per activity, chosen by what is true about it and varied by the id so the feed does not
 * read like a template. Consecutive cards never get the same line.
 */
export function promptsForFeed(items: { id: string; context: PromptContext }[]): string[] {
  const lines: string[] = [];
  for (const item of items) {
    const options = pool(item.context);
    let index = hash(item.id) % options.length;
    if (lines.length && options[index] === lines[lines.length - 1]) index = (index + 1) % options.length;
    // Pools of one cannot vary; fall through to the default pool instead of repeating.
    lines.push(options.length > 1 || options[index] !== lines[lines.length - 1] ? options[index] : DEFAULT[hash(item.id) % DEFAULT.length]);
  }
  return lines;
}
