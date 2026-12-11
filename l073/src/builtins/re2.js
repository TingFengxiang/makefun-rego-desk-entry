import { RegoError } from '../core/errors.js';
import { builtinError, operandOf } from '../core/operands.js';
import { defineBuiltin } from '../core/registry.js';
import { parse } from './re2/parser.js';
import { program } from './re2/program.js';
import { matcher } from './re2/vm.js';

/** Search from a code-point offset. Capture spans are half-open, with [-1, -1] for a group that did not participate. */
export function compileRegex(pattern) {
  const { root, names } = parse(pattern);
  const compiled = program(root);
  return { names, exec: matcher(compiled, names.length) };
}

function match([pattern, value]) {
  const name = 'regex.match';
  operandOf(name, 1, pattern, 'string');
  operandOf(name, 2, value, 'string');
  try {
    return compileRegex(pattern).exec(value) !== null;
  } catch (err) {
    if (err instanceof RegoError) throw builtinError(name, err.message);
    throw err;
  }
}

function valid([pattern]) {
  if (typeof pattern !== 'string') return false;
  try {
    compileRegex(pattern);
    return true;
  } catch (err) {
    if (err instanceof RegoError) return false;
    throw err;
  }
}

defineBuiltin('regex.match', { fn: match });
defineBuiltin('regex.is_valid', { fn: valid });
