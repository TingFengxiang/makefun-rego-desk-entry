import { treeNodeAt } from '../../compiler/modules.js';
import { InternalError } from '../../core/errors.js';
import { evaluate } from '../../core/eval.js';
import { num } from '../../core/number.js';
import { hookOf, ruleOf } from '../../core/registry.js';
import { EMPTY_OBJECT, isArray, isNumber, isObject, isSet } from '../../core/value.js';

function lookup(value, key, base) {
  if (isObject(value)) return value.get(base && isNumber(key) ? key.text : key);
  if (isSet(value)) return value.has(key) ? key : undefined;
  if (!isArray(value)) return undefined;
  const text = isNumber(key) ? key.text : base && typeof key === 'string' ? key : '';
  const indexText = base ? /^[+-]?[0-9]+$/ : /^-?[0-9]+(?:\.0+)?$/;
  if (!indexText.test(text)) return undefined;
  // JS array indices fit exactly in a Number. Out-of-range indices cannot select a value.
  const index = Number(text);
  return index >= 0 && index < value.length ? value[index] : undefined;
}

function* keysOf(value) {
  if (isArray(value)) {
    for (let i = 0; i < value.length; i++) yield num(i);
  } else if (isObject(value)) {
    for (const [key] of value) yield key;
  } else if (isSet(value)) {
    yield* value;
  }
}

function* segmentValues(term, env, enumerate) {
  if (term.kind === 'Var' && !env.isBound(term.name)) {
    for (const key of enumerate()) yield [key, env.bind(term.name, key)];
  } else {
    yield* evaluate(term, env);
  }
}

function* walkValue(value, path, index, env, base = false) {
  if (value === undefined) return;
  if (index === path.length) {
    yield [value, env];
    return;
  }
  for (const [key, branch] of segmentValues(path[index], env, () => keysOf(value))) {
    yield* walkValue(lookup(value, key, base), path, index + 1, branch, base);
  }
}

function ruleEvaluator(kind) {
  const entry = ruleOf(kind);
  if (entry === undefined) throw new InternalError(`no rule evaluator for ${kind}`);
  return entry;
}

function ruleValue(ruleSet, ctx) {
  const entry = ruleEvaluator(ruleSet.kind);
  // Seed rule entries are throwing functions. Landed entries have the registry shape.
  return typeof entry === 'function' ? entry(ruleSet, ctx) : entry.value(ruleSet, ctx);
}

function document(base, node, ctx) {
  if (node === undefined) return base;
  if (node.rules !== null && node.rules.kind !== 'function') {
    return base === undefined ? ruleValue(node.rules, ctx) : hookOf('merge')(base, node, ctx);
  }
  if (node.children.size === 0) {
    if (base !== undefined || node.rules !== null) return base;
    return EMPTY_OBJECT;
  }
  if (base !== undefined && !(isObject(base) && base.size === 0)) return hookOf('merge')(base, node, ctx);
  return hookOf('extent')(node, ctx);
}

function* walkObjectRule(base, node, path, index, env) {
  const ruleSet = node.rules;
  const evaluateRule = ruleEvaluator(ruleSet.kind);
  if (typeof evaluateRule === 'function') {
    evaluateRule(ruleSet, env.ctx);
    return;
  }
  for (const [key, branch] of evaluate(path[index], env)) {
    const value = evaluateRule.lookup(ruleSet, key, branch.ctx);
    if (value !== undefined) {
      yield* walkValue(value, path, index + 1, branch);
    } else {
      yield* walkData(lookup(base, key, true), treeNodeAt(node, [key]), path, index + 1, branch);
    }
  }
}

function* walkData(base, node, path, index, env) {
  const kind = node?.rules?.kind;
  const next = path[index];
  const unbound = next?.kind === 'Var' && !env.isBound(next.name);
  if (node === undefined) {
    yield* walkValue(base, path, index, env, true);
  } else if (next === undefined || unbound || (kind !== undefined && kind !== 'function' && kind !== 'object')) {
    const value = document(base, node, env.ctx);
    yield* walkValue(value, path, index, env, value === base);
  } else if (kind === 'object') {
    yield* walkObjectRule(base, node, path, index, env);
  } else {
    for (const [key, branch] of evaluate(next, env)) {
      const child = treeNodeAt(node, [key]);
      yield* walkData(lookup(base, key, true), child, path, index + 1, branch);
    }
  }
}

export function* evalRef({ head, path }, env) {
  if (head.kind === 'Var' && !env.isBound(head.name)) {
    if (head.name === 'data') {
      yield* walkData(env.ctx.data, env.ctx.program.tree ?? undefined, path, 0, env);
      return;
    }
    if (head.name === 'input') {
      yield* walkValue(env.ctx.input, path, 0, env);
      return;
    }
  }
  for (const [value, branch] of evaluate(head, env)) yield* walkValue(value, path, 0, branch);
}

export function dataAt(path, env) {
  const terms = path.map((value) => ({ kind: 'Scalar', text: '', value }));
  for (const [value] of walkData(env.ctx.data, env.ctx.program.tree ?? undefined, terms, 0, env)) return value;
  return undefined;
}
