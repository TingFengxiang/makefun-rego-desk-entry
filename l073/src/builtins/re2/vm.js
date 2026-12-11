import { word } from './classes.js';

function satisfied(at, runes, pos) {
  switch (at) {
    case 'A': return pos === 0;
    case 'z': return pos === runes.length;
    case '^': return pos === 0 || runes[pos - 1] === 10;
    case '$': return pos === runes.length || runes[pos] === 10;
    default: return (word(runes[pos - 1]) !== word(runes[pos])) === (at === 'b');
  }
}

// At one input position the first thread to visit a pc dominates every later
// arrival there. Captures affect the result, never the available transitions.
function step(code, pending, runes, pos) {
  const seen = new Set();
  const next = [];
  while (pending.length) {
    const { pc, slots } = pending.pop();
    if (seen.has(pc)) continue;
    seen.add(pc);
    const inst = code[pc];
    switch (inst.op) {
      case 'match': return { next, winner: slots };
      case 'split':
        pending.push({ pc: inst.second, slots }, { pc: inst.first, slots });
        break;
      case 'save': {
        const saved = slots.slice();
        saved[inst.slot] = pos;
        pending.push({ pc: inst.next, slots: saved });
        break;
      }
      case 'assert':
        if (satisfied(inst.at, runes, pos)) pending.push({ pc: inst.next, slots });
        break;
      case 'rune':
        if (pos < runes.length && inst.test(runes[pos])) next.push({ pc: inst.next, slots });
        break;
    }
  }
  return { next, winner: null };
}

function result(slots, end, count) {
  const match = [slots[0], end];
  const groups = [match];
  for (let i = 1; i < count; i++) groups.push([slots[2 * i] ?? -1, slots[2 * i + 1] ?? -1]);
  return { match, groups };
}

function execute({ code, entry }, count, runes, from) {
  let threads = [];
  let bestSlots = null;
  let end = 0;
  for (let pos = Math.max(0, Math.ceil(from)); pos <= runes.length; pos++) {
    // Older starts have priority over a fresh unanchored search thread.
    if (!bestSlots) threads.push({ pc: entry, slots: [pos] });
    const { next, winner } = step(code, threads.reverse(), runes, pos);
    if (winner) {
      bestSlots = winner;
      end = pos;
    }
    if (bestSlots && !next.length) break;
    threads = next;
  }
  return bestSlots && result(bestSlots, end, count);
}

// Successive find/split calls advance a code-point offset through the same text.
export function matcher(compiled, count) {
  let previous;
  let runes;
  return (text, from = 0) => {
    if (text !== previous) {
      runes = Array.from(text, ch => ch.codePointAt(0));
      previous = text;
    }
    return execute(compiled, count, runes, from);
  };
}
