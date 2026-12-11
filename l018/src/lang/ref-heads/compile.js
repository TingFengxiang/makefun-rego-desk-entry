import { runChecks } from '../../compiler/modules/checks.js';
import { walk } from '../../core/ast-walk.js';
import { CODES } from '../../core/errors.js';
import { makeBuiltinRef } from '../../parser/expr.js';

// A partial object head is also a reference head. When both share a ground
// prefix, their resolved paths determine whether their values conflict.
function combineKinds(tree) {
  let changed = false;
  const pending = [tree];
  while (pending.length > 0) {
    const node = pending.pop();
    const rs = node.rules;
    if (rs?.kinds.size === 2 && rs.kinds.has('ref') && rs.kinds.has('object')) {
      rs.kinds.delete('object');
      rs.kind = 'ref';
      changed = true;
    }
    for (const child of node.children.values()) pending.push(child);
  }
  return changed;
}

function hasIteratingRef(term) {
  let found = false;
  walk([term], (node) => {
    if (node.kind === 'Ref' && node.path.some((segment) => segment.kind === 'Var')) found = true;
    return !found;
  });
  return found;
}

function captureKey(term, key) {
  const call = {
    kind: 'Call', text: term.text, fn: makeBuiltinRef('assign'), args: [key, term],
    target: { kind: 'builtin', name: 'assign' }, infix: ':=',
  };
  return { kind: 'Expr', text: term.text, term: call, negated: false, with: [] };
}

// The modules check examines each head segment in isolation. A reference in
// a key can bind an index used by other segments or by the head value.
function captureIteratingKeys(ordered) {
  let changed = false;
  for (const mod of ordered) {
    for (const rule of mod.rules) {
      if (rule.kind !== 'ref') continue;
      const captures = [];
      const path = rule.ref.path.map((term, index) => {
        if (!hasIteratingRef(term)) return term;
        const key = { kind: 'Var', text: term.text, name: `$ref_key_${index}` };
        captures.push(captureKey(term, key));
        return key;
      });
      if (captures.length === 0) continue;
      rule.ref = { ...rule.ref, path };
      rule.body = [...rule.body, ...captures];
      changed = true;
    }
  }
  return changed;
}

function checkWithCaptures(ordered, program, error) {
  if (error.code !== CODES.unsafeVar || !captureIteratingKeys(ordered)) return false;
  runChecks(ordered, program.tree, program.query);
  return true;
}

export function reviewModules(stage, error, program) {
  if (stage !== 'modules') return;
  const mixed = error.code === CODES.type && error.message.startsWith('conflicting rules ');
  if (!mixed && error.code !== CODES.unsafeVar) return;
  const ordered = Object.keys(program.modules).sort().map((index) => program.modules[index]);
  if (!mixed) return checkWithCaptures(ordered, program, error);
  if (!combineKinds(program.tree)) return;
  try {
    runChecks(ordered, program.tree, program.query);
  } catch (nextError) {
    if (!checkWithCaptures(ordered, program, nextError)) throw nextError;
  }
  return true;
}
