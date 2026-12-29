import type { StudentHints } from 'crypto-lab-hidden-bit/experiments';

/**
 * Three hints per Challenge exercise, by exercise id. The shared panel opens them
 * one at a time, above the worked solution, and only when the student asks.
 * `look` only points at something, `idea` names the property, and `outline` gives
 * the method in words. No hint is code.
 */
export const HINTS = {
  'full-lsb': {
    look: 'Changing only the last bit can turn 100 into 101, or 101 into 100. It can never turn 100 into 99. Which values can turn into each other?',
    idea: 'The values form pairs: 0 and 1, 2 and 3, and so on. After a full fill, the two values of a pair appear about equally often. In these untouched pictures, the two counts are usually far apart.',
    outline: 'Count how often each value from 0 to 255 appears in rgb. For every pair, compare the two counts, and add up how different they are. Print the total for a few games to choose a limit. Return 1 if the pairs are nearly equal, and 0 if they are far apart.',
  },
} as const satisfies Readonly<Record<string, StudentHints>>;
