// L018-ref-heads: rules whose reference has a dynamic segment before the last,
// and contains rules with a dynamic segment anywhere in the reference.

import { writtenKey } from '../compiler/modules.js';
import { afterStages, onStageError } from '../core/compile.js';
import { CODES, regoError } from '../core/errors.js';
import { intercept } from '../core/eval.js';
import { defineRule } from '../core/registry.js';
import { refPathText } from '../core/text.js';
import { valueStep, walkWithStep } from '../eval/eval/lookup.js';
import { reviewModules } from './ref-heads/compile.js';
import { refDocument } from './ref-heads/document.js';

const programsWithRefs = new WeakSet();
const installedCaches = new WeakSet();
const activeRules = new WeakMap();

function refValue(rs, ctx, key) {
  const stack = activeRules.get(ctx) ?? [];
  const index = stack.indexOf(rs);
  if (index !== -1) {
    const cycle = [...stack.slice(index), rs].map((entry) => refPathText(entry.path)).join(' -> ');
    throw regoError(CODES.recursion, `rule ${refPathText(rs.path)} is recursive: ${cycle}`);
  }
  activeRules.set(ctx, stack);
  stack.push(rs);
  try {
    return refDocument(rs, ctx, key);
  } finally {
    stack.pop();
  }
}

// The evaluation core consults the context cache before its built-in rule
// dispatch. Keep the existing cache for other kinds and for finished values.
function installCache(ctx) {
  const cache = ctx.cache;
  const has = cache.has.bind(cache);
  cache.has = (rs) => {
    if (has(rs)) return true;
    if (rs?.kind !== 'ref') return false;
    cache.set(rs, refValue(rs, ctx));
    return true;
  };
  installedCaches.add(ctx);
}

function knownKey(term, env) {
  if (term.kind === 'Scalar') return term.value;
  if (term.kind === 'Var') return env.lookup(term.name);
  return undefined;
}

function* walkBranch(rs, key, path, index, env) {
  const doc = refValue(rs, env.ctx, key);
  yield* walkWithStep(doc.get(key), path, index, env, valueStep);
}

// A lookup under a known first key need only build that branch. A conflicting
// definition under another key matters when reading the whole document.
function lookupBranch(path, env) {
  let node = env.ctx.program.tree;
  for (let index = 0; index < path.length && node !== undefined; index += 1) {
    const key = knownKey(path[index], env);
    if (key === undefined) return undefined;
    if (node.rules?.kind === 'ref') {
      return walkBranch(node.rules, key, path, index + 1, env);
    }
    if (node.rules !== null) return undefined;
    node = node.children.get(writtenKey(key));
  }
  return undefined;
}

intercept('node', 'Ref', (node, env, next) => {
  const { ctx } = env;
  if (!programsWithRefs.has(ctx.program)) return next();
  if (!installedCaches.has(ctx)) installCache(ctx);
  if (node.head.kind === 'Var' && node.head.name === 'data' && !env.isBound('data')) {
    return lookupBranch(node.path, env) ?? next();
  }
  return next();
});

onStageError(reviewModules);

afterStages((program) => {
  if (program.modules.some((mod) => mod.rules.some((rule) => rule.kind === 'ref'))) programsWithRefs.add(program);
});

defineRule('ref', { value: refValue });
