import { treeNodeAt } from '../../compiler/modules.js';
import { Env } from '../../core/env.js';
import { CODES, RegoError, regoError } from '../../core/errors.js';
import { evalBody, evaluate } from '../../core/eval.js';
import { equal, keyOf, objectOf, setOf } from '../../core/value.js';
import { evalArgs } from '../../eval/eval/builtins.js';
import { nodeDocument } from '../../eval/eval/rules.js';

function branch() {
  return { children: new Map(), value: undefined, members: null };
}

function conflict() {
  throw regoError(CODES.evalConflict, 'object keys must be unique');
}

function insert(root, path, value, members) {
  let node = root;
  for (const key of path) {
    const id = keyOf(key);
    if (!node.children.has(id)) node.children.set(id, [key, branch()]);
    node = node.children.get(id)[1];
  }
  if (members) {
    if (node.members === null) node.members = [];
    for (const member of value) node.members.push(member);
  } else {
    if (node.value !== undefined && !equal(node.value, value)) conflict();
    if (node.value === undefined) node.value = value;
  }
}

function materialize(node) {
  let generated;
  if (node.children.size > 0) {
    if (node.members !== null) conflict();
    generated = objectOf([...node.children.values()].map(([key, child]) => [key, materialize(child)]));
  } else if (node.members !== null) {
    generated = setOf(node.members);
  }
  if (node.value === undefined) return generated;
  if (generated !== undefined && !equal(node.value, generated)) conflict();
  return node.value;
}

function* guarded(iterable, ctx) {
  try {
    yield* iterable;
  } catch (error) {
    if (ctx.strict || !(error instanceof RegoError)) throw error;
    if (error.code !== CODES.evalType && error.code !== CODES.evalBuiltin) throw error;
    ctx.builtinErrors.push(error);
  }
}

function collectRule(rule, ctx, root, prefix, selected) {
  const dynamic = rule.ref.path.findIndex((term) => term.kind !== 'Scalar');
  const [first, ...rest] = rule.ref.path.slice(dynamic);
  const contains = rule.kind === 'ref' && rule.key !== null;
  const term = contains ? rule.key : rule.value;
  for (const env of guarded(evalBody(rule.body, Env.of(ctx)), ctx)) {
    for (const [key, next] of guarded(evaluate(first, env), ctx)) {
      if (selected !== undefined && !equal(key, selected)) continue;
      for (const [keys, tailEnv] of guarded(evalArgs(rest, next), ctx)) {
        const values = term === null ? [[true]] : guarded(evaluate(term, tailEnv), ctx);
        const path = [...prefix, key, ...keys];
        for (const [value] of values) insert(root, path, contains ? [value] : value, contains);
      }
    }
  }
}

function collectNode(node, ctx, root, prefix, selected) {
  const rs = node.rules;
  if (rs?.kind === 'ref' || rs?.kind === 'object') {
    for (const rule of rs.rules) collectRule(rule, ctx, root, prefix, selected);
  } else if (rs !== null) {
    const value = nodeDocument(node, ctx);
    if (value !== undefined) insert(root, prefix, value, rs.kind === 'set');
  }
  // Keep the exact rule paths so that an object assigned at an intermediate
  // path can conflict with a separately defined descendant.
  for (const child of node.children.values()) {
    if (selected !== undefined && !equal(child.key, selected)) continue;
    collectNode(child, ctx, root, [...prefix, child.key], undefined);
  }
}

export function refDocument(rs, ctx, selected) {
  const root = branch();
  const node = treeNodeAt(ctx.program.tree, rs.path);
  collectNode(node, ctx, root, [], selected);
  return materialize(root) ?? objectOf();
}
