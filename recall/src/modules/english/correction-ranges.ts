// Match the word boundaries used by answerCorrections. Keep separators separate
// so inserting punctuation or whitespace doesn't change an adjacent word.
const tokens = /[\p{L}\p{M}\p{N}_]+|./gsu;

const word = /[\p{L}\p{M}\p{N}_]/u;

// A repeated word has no unambiguous position when both sides changed.
function uniqueStarts(parts:string[]) {
  const starts = new Map<string,number>();
  let offset = 0;
  for (const part of parts) {
    if (word.test(part)) starts.set(part, starts.has(part) ? -1 : offset);
    offset += part.length;
  }
  return starts;
}

function findMiddleWords(oldTokens:string[], newTokens:string[], left:number, right:number) {
  const matches = new Map<number,{start:number;end:number}>();
  const newStarts = uniqueStarts(newTokens);
  for (const [part, oldStart] of uniqueStarts(oldTokens)) {
    if (oldStart < left || oldStart >= right) continue;
    const start = newStarts.get(part);
    if (start !== undefined && start >= 0) matches.set(oldStart, {start, end:start + part.length});
  }
  return matches;
}

/** Remap checked spans after a textarea edit. Offsets are UTF-16, end exclusive. */
export function remapCorrections<T extends {start:number;end:number}>(
  before:string, after:string, ranges:readonly T[],
):T[] {
  if (!ranges.length || before === after) return [...ranges];

  const oldTokens = before.match(tokens) ?? [];
  const newTokens = after.match(tokens) ?? [];
  const limit = Math.min(oldTokens.length, newTokens.length);
  let prefixEnd = 0;
  let suffixStart = before.length;

  // Compare whole words so "go" survives "going go", but not "going".
  let prefix = 0;
  while (prefix < limit && oldTokens[prefix] === newTokens[prefix]) {
    prefixEnd += oldTokens[prefix].length;
    prefix++;
  }
  // Prefer the prefix for ambiguous repeats. Never reuse a token on both sides.
  for (let i = 1; i <= limit - prefix; i++) {
    const token = oldTokens[oldTokens.length - i];
    if (token !== newTokens[newTokens.length - i]) break;
    suffixStart -= token.length;
  }

  const shift = after.length - before.length;
  const kept:T[] = [];
  let middle:ReturnType<typeof findMiddleWords> | undefined;
  for (const range of ranges) {
    if (range.end <= prefixEnd) kept.push(range);
    else if (range.start >= suffixStart) {
      kept.push({...range, start:range.start + shift, end:range.end + shift});
    } else if (range.start >= prefixEnd && range.end <= suffixStart && suffixStart + shift > prefixEnd) {
      // A paste can replace both ends. Index words once, only if a span needs recovery.
      middle ??= findMiddleWords(oldTokens, newTokens, prefixEnd, suffixStart);
      const match = middle.get(range.start);
      if (match && match.end - match.start === range.end - range.start) kept.push({...range, ...match});
    }
  }
  return kept;
}
