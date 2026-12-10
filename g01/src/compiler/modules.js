import { catalogueEntry } from '../core/catalogue.js';
import { CODES, compileErrors } from '../core/errors.js';
import { defineStage } from '../core/registry.js';
import { ASSIGN, ROOT_DOCUMENTS } from '../core/syntax.js';
import { compareStrings } from '../core/value.js';
import { ensurePath, groundPath, newNode, treeNodeAt } from './modules/tree.js';

export { treeNodeAt };

const fileName = (mod, index) => `module-${mod.rules[0]?.module ?? index}.rego`;

function addRule(packageNode, rule) {
  const node = ensurePath(packageNode, [rule.ref.head.name, ...groundPath(rule.ref.path)]);
  const ruleSet = node.rules ??= { path: node.path, kind: rule.kind, rules: [], default: null };
  if (rule.default) {
    ruleSet.default ??= rule;
  } else {
    ruleSet.rules.push(rule);
  }
}

function qualify(ref, names) {
  const path = names.get(ref.head.name);
  if (path === undefined || ref.head.kind !== 'Var') return ref;
  return { ...ref, head: { kind: 'Var', text: '', name: 'data' }, path: [...path, ...ref.path] };
}

function callTarget(fn, tree) {
  if (fn.head.kind !== 'Var') return null;
  const path = groundPath(fn.path);
  if (fn.path.length !== path.length) return null;
  if (fn.head.name === 'data' && treeNodeAt(tree, path)?.rules?.kind === 'function') {
    return { kind: 'function', path };
  }
  if (!path.every((key) => typeof key === 'string')) return null;
  // A dotted builtin name has one identifier per segment.
  if (path.some((key) => !/^[a-zA-Z_][a-zA-Z0-9_]*$/.test(key))) return null;
  const name = [fn.head.name, ...path].join('.');
  return catalogueEntry(name) === undefined ? null : { kind: 'builtin', name };
}

function rewrite(value, names, tree) {
  if (Array.isArray(value)) return value.map((item) => rewrite(item, names, tree));
  if (value === null || typeof value !== 'object') return value;
  switch (value.kind) {
    case 'Scalar':
      return value;
    case 'Var':
      return names.has(value.name) ? qualify({ kind: 'Ref', text: value.text, head: value, path: [] }, names) : value;
    case 'Ref': {
      const head = value.head.kind === 'Var' ? value.head : rewrite(value.head, names, tree);
      return qualify({ ...value, head, path: rewrite(value.path, names, tree) }, names);
    }
    case 'Call': {
      const fn = value.infix === null ? rewrite(value.fn, names, tree) : value.fn;
      return { ...value, fn, target: callTarget(fn, tree), args: rewrite(value.args, names, tree) };
    }
    default:
      return Object.fromEntries(Object.entries(value).map(([key, item]) => [key, rewrite(item, names, tree)]));
  }
}

function patternNames(term, names, errors) {
  switch (term?.kind) {
    case 'Var':
      names.delete(term.name);
      break;
    case 'ArrayTerm':
      for (const item of term.items) patternNames(item, names, errors);
      break;
    case 'ObjectTerm':
      for (const [, value] of term.entries) patternNames(value, names, errors);
      break;
    case 'Ref':
      if (errors !== undefined && term.path.length === 0 && ROOT_DOCUMENTS.includes(term.head.name)) {
        errors.push({ code: CODES.compile, message: `args must not shadow ${term.head.name} (use a different variable name)` });
      }
      break;
  }
}

function namesInRule(rule, globals, errors) {
  const names = new Map(globals);
  for (const arg of rule.args ?? []) patternNames(arg, names, errors);
  for (const literal of rule.body) {
    if (literal.kind === 'Some') {
      for (const term of literal.vars) patternNames(term, names);
    } else if (literal.kind === 'SomeIn') {
      patternNames(literal.key, names);
      patternNames(literal.value, names);
    } else if (literal.term?.kind === 'Call' && literal.term.fn.head.name === ASSIGN) {
      patternNames(literal.term.args[0], names);
    }
  }
  return names;
}

function resolveRule(rule, globals, tree, errors) {
  const names = namesInRule(rule, globals, errors);
  rule.ref = { ...rule.ref, path: rewrite(rule.ref.path, names, tree) };
  rule.key = rewrite(rule.key, names, tree);
  rule.value = rewrite(rule.value, names, tree);
  rule.body = rewrite(rule.body, names, tree);
  if (rule.else !== null) resolveRule(rule.else, globals, tree, errors);
}

function* assignments(value) {
  if (value === null || typeof value !== 'object' || value.kind === 'Scalar') return;
  if (value.kind === 'Expr' && value.term.kind === 'Call' && value.term.target?.name === ASSIGN) {
    yield value.term.args[0];
  }
  for (const child of Object.values(value)) yield* assignments(child);
}

function checkRootNames(rule, errors) {
  const name = rule.ref.head.name;
  if (ROOT_DOCUMENTS.includes(name)) {
    errors.push({ code: CODES.compile, message: `rules must not shadow ${name} (use a different rule name)` });
  }
  for (const term of assignments(rule.body)) {
    if (term?.kind === 'Ref' && term.path.length === 0 && ROOT_DOCUMENTS.includes(term.head.name)) {
      errors.push({ code: CODES.compile,
        message: `variables must not shadow ${term.head.name} (use a different variable name)` });
    }
  }
  if (rule.else !== null) checkRootNames(rule.else, errors);
}

function resolveModules(program) {
  const tree = newNode(null, []);
  const sorted = program.modules.map((mod, index) => [fileName(mod, index), mod])
    .sort(([a], [b]) => compareStrings(a, b));
  const samePackage = new Map();
  for (const [, mod] of sorted) {
    const parent = ensurePath(tree, groundPath(mod.package.path));
    if (!samePackage.has(parent)) samePackage.set(parent, new Map());
    const globals = samePackage.get(parent);
    for (const rule of mod.rules) {
      const name = rule.ref.head.name;
      globals.set(name, [...mod.package.path, { kind: 'Scalar', text: rule.ref.head.text, value: name }]);
      addRule(parent, rule);
    }
  }

  const errors = [];
  for (const [, mod] of sorted) {
    const parent = treeNodeAt(tree, groundPath(mod.package.path));
    for (const rule of mod.rules) resolveRule(rule, samePackage.get(parent), tree, errors);
  }
  if (errors.length > 0) throw compileErrors(errors);
  for (const [, mod] of sorted) {
    for (const rule of mod.rules) checkRootNames(rule, errors);
  }
  if (errors.length > 0) throw compileErrors(errors);
  program.tree = tree;
  program.query = rewrite(program.query, new Map(), tree);
}

defineStage('modules', resolveModules);
