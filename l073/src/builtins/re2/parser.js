import { bracket, escapeTest, literal } from './classes.js';
import { Scanner } from './scanner.js';

const flagBits = new Map([['i', 1], ['m', 2], ['s', 4], ['U', 8]]);
const simpleRepeat = new Map([['*', [0, Infinity]], ['+', [1, Infinity]], ['?', [0, 1]]]);
const counted = /\{(0|[1-9][0-9]*)(?:(,)(0|[1-9][0-9]*)?)?\}/y;
const assertions = new Set(['A', 'z', 'b', 'B']);

function bounds(s, start, ch) {
  if (ch !== '{') return simpleRepeat.get(ch);
  counted.lastIndex = start;
  const found = counted.exec(s.source);
  if (!found) return null;
  s.pos = counted.lastIndex;
  const min = Number(found[1]);
  const max = found[2] ? Number(found[3] ?? Infinity) : min;
  if (min > 1000 || (found[3] && max > 1000) || max < min) s.fail('invalid repeat count', start);
  return [min, max];
}

// Go budgets 128 MiB for the expanded program, counting 40 bytes per instruction.
const maxSize = Math.floor(128 * 1024 * 1024 / 40);
const empty = { kind: 'empty', nullable: true, factor: 1, height: 1, size: 1 };
const rune = test => ({ kind: 'rune', test, nullable: false, factor: 1, height: 1, size: 1 });
const assertion = at => ({ kind: 'assert', at, nullable: true, factor: 1, height: 1, size: 1 });

function combine(kind, children) {
  if (children.length === 0) return empty;
  if (children.length === 1) return children[0];
  // Noncapturing parentheses do not add another level of concatenation or alternation.
  const terms = children.flatMap(child => child.kind === kind ? child.children : [child]);
  const nullable = kind === 'sequence' ? terms.every(c => c.nullable) : terms.some(c => c.nullable);
  let size = kind === 'choice' ? terms.length - 1 : 0;
  let factor = 0;
  let height = 0;
  for (const child of terms) {
    size += child.size;
    factor = Math.max(factor, child.factor);
    height = Math.max(height, child.height);
  }
  return { kind, children: terms, nullable, factor, size, height: height + 1 };
}

function endSequence(frame) {
  frame.choices.push(combine('sequence', frame.terms));
  frame.terms = [];
}

function close(frame) {
  endSequence(frame);
  const body = combine('choice', frame.choices);
  if (!frame.group) return body;
  const { nullable, factor, height } = body;
  return { kind: 'capture', group: frame.group, body, nullable, factor, size: body.size + 2, height: height + 1 };
}

function addRepeat(s, frame, start, previous, [min, max]) {
  const lazy = s.eat('?') !== Boolean(frame.flags & 8);
  if (previous !== null) s.fail('invalid nested repetition operator', previous);
  const body = frame.terms.pop();
  if (!body) s.fail('missing argument to repetition operator', start);
  const copies = max === Infinity ? min : max;
  const factor = Math.max(1, copies) * body.factor;
  if (copies > 1 && factor > 1000) s.fail('invalid repeat count', start);
  const size = max === Infinity
    ? Math.max(1, min) * body.size + (min === 0 && body.nullable ? 2 : 1)
    : max * body.size + max - min;
  frame.terms.push({
    kind: 'repeat', body, min, max, lazy, size, factor: max === 0 ? 0 : factor,
    nullable: min === 0 || body.nullable, height: body.height + 1,
  });
}

function flags(s, start, bits) {
  let removing = false;
  let needFlag = false;
  for (;;) {
    const ch = s.take();
    if (!needFlag && (ch === ')' || ch === ':')) return { bits, scoped: ch === ':' };
    if (!removing && ch === '-') {
      removing = true;
      needFlag = true;
    } else {
      const bit = flagBits.get(ch);
      if (!bit) s.fail('invalid or unsupported Perl syntax', start);
      bits = removing ? bits & ~bit : bits | bit;
      needFlag = false;
    }
  }
}

function groupName(s, start) {
  const end = s.source.indexOf('>', s.pos);
  if (end < 0) s.fail('invalid named capture', start, s.source.length);
  const name = s.source.slice(s.pos, end);
  s.pos = end + 1;
  if (!/^[A-Za-z0-9_]+$/.test(name)) s.fail('invalid named capture', start);
  return name;
}

const frameOf = (bits, group) => ({ flags: bits, group, terms: [], choices: [] });

function openGroup(s, start, stack, names) {
  const frame = stack.at(-1);
  let name = '';
  if (s.eat('?')) {
    if (s.eat('P<') || s.eat('<')) name = groupName(s, start);
    else {
      const { bits, scoped } = flags(s, start, frame.flags);
      if (scoped) stack.push(frameOf(bits, 0));
      else frame.flags = bits;
      return;
    }
  }
  stack.push(frameOf(frame.flags, names.length));
  names.push(name);
}

function quoted(s, frame, insensitive) {
  const end = s.source.indexOf('\\E', s.pos);
  const text = s.source.slice(s.pos, end < 0 ? s.source.length : end);
  for (const ch of text) frame.terms.push(rune(literal(ch.codePointAt(0), insensitive)));
  s.pos += text.length;
  s.eat('\\E');
}

function atom(s, frame, start, ch) {
  const insensitive = Boolean(frame.flags & 1);
  const multiline = Boolean(frame.flags & 2);
  if (ch === '^') return assertion(multiline ? '^' : 'A');
  if (ch === '$') return assertion(multiline ? '$' : 'z');
  if (ch === '.') return rune(frame.flags & 4 ? () => true : r => r !== 10);
  if (ch === '[') return rune(bracket(s, start, insensitive));
  if (ch !== '\\') return rune(literal(ch.codePointAt(0), insensitive));
  const escaped = s.take();
  if (assertions.has(escaped)) return assertion(escaped);
  if (escaped === 'Q') {
    quoted(s, frame, insensitive);
    return null;
  }
  return rune(escapeTest(s, start, escaped, insensitive));
}

export function parse(pattern) {
  const s = new Scanner(pattern);
  const names = [''];
  const stack = [frameOf(0, 0)];
  let previous = null;
  while (s.pos < pattern.length) {
    const start = s.pos;
    const ch = s.take();
    const frame = stack.at(-1);
    const counts = bounds(s, start, ch);
    if (counts) {
      addRepeat(s, frame, start, previous, counts);
      previous = start;
      continue;
    }
    previous = null;
    if (ch === '(') openGroup(s, start, stack, names);
    else if (ch === '|') endSequence(frame);
    else if (ch === ')') {
      if (stack.length === 1) s.fail('unexpected )', 0, pattern.length);
      stack.pop();
      stack.at(-1).terms.push(close(frame));
    } else {
      const node = atom(s, frame, start, ch);
      if (node) frame.terms.push(node);
    }
  }
  if (stack.length !== 1) s.fail('missing closing )');
  const root = close(stack[0]);
  if (root.height > 1000) s.fail('expression nests too deeply');
  if (root.size > maxSize) s.fail('expression too large');
  return { root, names };
}
