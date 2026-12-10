import { treeNodeAt } from '../compiler/modules.js';
import { catalogueEntry } from '../core/catalogue.js';
import { CODES, InternalError, RegoError } from '../core/errors.js';
import { evaluate, match } from '../core/eval.js';
import { builtinOf, defineMatch, defineNode, ruleOf, specialOf } from '../core/registry.js';
import { equal, holds } from '../core/value.js';
import { evalRef } from './eval/refs.js';

export { dataAt } from './eval/refs.js';

function* scalar(term, env) {
  yield [term.value, env];
}

function* variable(term, env) {
  const value = env.lookup(term.name);
  if (value !== undefined) yield [value, env];
}

function* matchVar(term, value, env) {
  const old = env.lookup(term.name);
  if (old === undefined) yield env.bind(term.name, value);
  else if (equal(old, value)) yield env;
}

export function* evalArgs(terms, env, index = 0, prefix = []) {
  if (index === terms.length) {
    yield [prefix, env];
    return;
  }
  for (const [value, branch] of evaluate(terms[index], env)) {
    yield* evalArgs(terms, branch, index + 1, [...prefix, value]);
  }
}

function* builtinValues(name, impl, args, env) {
  try {
    const bctx = { name, ctx: env.ctx };
    if (impl.fn !== undefined) yield impl.fn(args, bctx);
    else yield* impl.relation(args, bctx);
  } catch (err) {
    if (!(err instanceof RegoError) || (err.code !== CODES.evalBuiltin && err.code !== CODES.evalType)) throw err;
    env.ctx.builtinErrors.push(err);
  }
}

function* callValues(call, env, arity, valuesOf) {
  if (call.args.length < arity || call.args.length > arity + 1) return;
  const output = call.args[arity];
  const inputs = call.args.slice(0, arity);
  for (const [args, branch] of evalArgs(inputs, env)) {
    for (const value of valuesOf(args, branch)) {
      if (value === undefined) continue;
      if (output === undefined) yield [value, branch];
      else for (const matched of match(output, value, branch)) yield [true, matched];
    }
  }
}

function* evalBuiltin(call, env, name) {
  const special = specialOf(name);
  if (special !== undefined) {
    for (const branch of special(call, env)) yield [true, branch];
    return;
  }

  const impl = builtinOf(name);
  if (impl === undefined) throw new InternalError(`no builtin evaluator for ${name}`);
  yield* callValues(call, env, catalogueEntry(name).arity, (args, branch) => builtinValues(name, impl, args, branch));
}

function* evalFunction(call, env, path) {
  const ruleSet = treeNodeAt(env.ctx.program.tree, path)?.rules;
  if (!ruleSet) return;
  const entry = ruleOf('function');
  if (entry === undefined) throw new InternalError('no function evaluator');
  const arity = (ruleSet.rules[0] ?? ruleSet.default).args.length;
  const invoke = typeof entry === 'function' ? entry : entry.call;
  yield* callValues(call, env, arity, (args, branch) => invoke(ruleSet, args, branch));
}

function* evalCall(call, env) {
  const target = call.target;
  if (target?.kind === 'builtin') yield* evalBuiltin(call, env, target.name);
  else if (target?.kind === 'function') yield* evalFunction(call, env, target.path);
}

function* expression({ term, capture }, env) {
  for (const [value, branch] of evaluate(term, env)) {
    if (capture !== undefined) yield branch.bind(capture, value);
    else if (holds(value)) yield branch;
  }
}

defineNode('Scalar', scalar);
defineNode('Var', variable);
defineNode('Ref', evalRef);
defineNode('Call', evalCall);
defineNode('Expr', expression);
defineMatch('Var', matchVar);
