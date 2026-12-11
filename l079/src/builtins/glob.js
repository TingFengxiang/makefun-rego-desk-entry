import { builtinError, operandElementError, operandOf, operandTypeError } from '../core/operands.js';
import { defineBuiltin } from '../core/registry.js';

const MATCH = 'glob.match';
const QUOTE_META = 'glob.quote_meta';
const META = '*?[]{}\\';

function utf8Width(point) {
  const code = point.codePointAt(0);
  if (code <= 0x7f) return 1;
  if (code <= 0x7ff) return 2;
  return code <= 0xffff ? 3 : 4;
}

function syntaxError(points, end, reason) {
  let offset = 0;
  for (let i = 0; i < end; i++) offset += utf8Width(points[i]);
  return builtinError(MATCH, `glob: syntax error at ${offset}: ${reason}`);
}

// Read one literal, resolving an escape if present. `end` is the next unread index.
function readLiteral(points, start) {
  const escaped = points[start] === '\\';
  const index = escaped ? start + 1 : start;
  if (index === points.length) {
    throw syntaxError(points, index, escaped ? 'trailing backslash' : 'unexpected end of input');
  }
  return { point: points[index], end: index + 1 };
}

function readRange(points, first, negated) {
  const last = readLiteral(points, first.end + 1);
  if (last.end === points.length) throw syntaxError(points, last.end, 'unexpected end of input');
  const end = last.end + 1;
  if (points[last.end] !== ']') throw syntaxError(points, end, 'expected close range character');
  const lo = first.point.codePointAt(0);
  const hi = last.point.codePointAt(0);
  if (hi < lo) throw syntaxError(points, end, 'range hi character is less than lo');
  return { instruction: { op: 'range', negated, lo, hi }, end };
}

function readClass(points, start) {
  const negated = points[start] === '!' || points[start] === '^';
  const firstIndex = negated ? start + 1 : start;
  const first = readLiteral(points, firstIndex);
  if (points[first.end] === '-') return readRange(points, first, negated);

  const members = new Set([first.point]);
  let index = first.end;
  while (index < points.length && points[index] !== ']') {
    const { point, end } = readLiteral(points, index);
    members.add(point);
    index = end;
  }
  if (index === points.length) {
    if (points[firstIndex] === ']') throw syntaxError(points, first.end, 'could not parse range');
    throw syntaxError(points, index, 'unexpected end of input');
  }
  return { instruction: { op: 'class', negated, members }, end: index + 1 };
}

function openGroup(program, groups) {
  const targets = [program.length + 1];
  program.push({ op: 'branch', targets });
  groups.push({ targets, exits: [] });
}

function nextAlternative(program, group) {
  const exit = { op: 'jump', target: null };
  program.push(exit);
  group.exits.push(exit);
  group.targets.push(program.length);
}

function compileProgram(points) {
  const program = [];
  const groups = [];
  let index = 0;
  while (index < points.length) {
    const point = points[index++];
    if (point === '*') {
      const op = points[index] === '*' ? 'super' : 'star';
      while (points[index] === '*') index++;
      program.push({ op });
    } else if (point === '?') {
      program.push({ op: 'single' });
    } else if (point === '[') {
      const { instruction, end } = readClass(points, index);
      program.push(instruction);
      index = end;
    } else if (point === '{') {
      openGroup(program, groups);
    } else if (point === '}') {
      const group = groups.pop();
      if (group === undefined) throw syntaxError(points, index, 'unexpected `}`');
      for (const exit of group.exits) exit.target = program.length;
    } else if (point === ',' && groups.length > 0) {
      nextAlternative(program, groups.at(-1));
    } else {
      const literal = readLiteral(points, index - 1);
      program.push({ op: 'literal', point: literal.point });
      index = literal.end;
    }
  }
  if (groups.length > 0) throw syntaxError(points, index, 'unclosed `{`');
  program.push({ op: 'accept' });
  return program;
}

function consumes(instruction, point, atDelimiter) {
  switch (instruction.op) {
    case 'single': return !atDelimiter;
    case 'class': return instruction.members.has(point) !== instruction.negated;
    case 'range': {
      const code = point.codePointAt(0);
      return (instruction.lo <= code && code <= instruction.hi) !== instruction.negated;
    }
    default: return point === instruction.point;
  }
}

function testGlob(program, delimiters, value) {
  const points = [...value];
  let active = new Set([0]);
  for (let index = 0; index <= points.length && active.size > 0; index++) {
    const point = points[index];
    const atDelimiter = delimiters.some((delimiter) => delimiter.every((part, i) => points[index + i] === part));
    const next = new Set();
    // A Set iterator visits newly added states. Each instruction runs at most once at this position.
    for (const pc of active) {
      const instruction = program[pc];
      switch (instruction.op) {
        case 'branch':
          for (const target of instruction.targets) active.add(target);
          break;
        case 'jump':
          active.add(instruction.target);
          break;
        case 'star':
        case 'super':
          active.add(pc + 1);
          if (point !== undefined && (instruction.op === 'super' || !atDelimiter)) next.add(pc);
          break;
        case 'accept':
          if (point === undefined) return true;
          break;
        default:
          if (point !== undefined && consumes(instruction, point, atDelimiter)) next.add(pc + 1);
      }
    }
    active = next;
  }
  return false;
}

/** Compiles a string pattern with explicit string delimiters for repeated whole-string `test(value)` calls. */
export function compileGlob(pattern, delimiters) {
  const program = compileProgram([...pattern]);
  const separators = delimiters.map((delimiter) => [...delimiter]);
  return { test: (value) => testGlob(program, separators, value) };
}

function match([pattern, delimiters, value]) {
  operandOf(MATCH, 1, pattern, 'string');
  const separators = matchDelimiters(delimiters);
  operandOf(MATCH, 3, value, 'string');
  return compileGlob(pattern, separators).test(value);
}

function matchDelimiters(delimiters) {
  if (delimiters === null) return [];
  if (!Array.isArray(delimiters)) throw operandTypeError(MATCH, 2, delimiters, 'array of strings');
  for (const delimiter of delimiters) {
    if (typeof delimiter !== 'string') throw operandElementError(MATCH, 2, delimiters, delimiter, 'string');
  }
  return delimiters.length === 0 ? ['.'] : delimiters;
}

function quoteMeta([value]) {
  operandOf(QUOTE_META, 1, value, 'string');
  return [...value].map((point) => META.includes(point) ? `\\${point}` : point).join('');
}

defineBuiltin(MATCH, { fn: match });
defineBuiltin(QUOTE_META, { fn: quoteMeta });
