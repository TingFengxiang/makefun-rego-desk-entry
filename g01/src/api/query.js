import { Env } from '../core/env.js';
import { evalBody } from '../core/eval.js';
import { builtinOf } from '../core/registry.js';

function* termsIn(value, skipClosures) {
  if (value === null || typeof value !== 'object') return;
  if (value.kind !== undefined) yield value;
  if (value.kind === 'Scalar' || (skipClosures && value.kind?.endsWith('Compr'))) return;
  for (const child of Object.values(value)) yield* termsIn(child, skipClosures);
}

function iterates(query) {
  for (const term of termsIn(query, true)) {
    if (term.kind === 'Ref' && term.path.some((segment) => segment.kind === 'Var')) return true;
    if (term.kind === 'Call' && term.target?.kind === 'builtin' && builtinOf(term.target.name)?.relation) return true;
  }
  return false;
}

export function* queryRows(ctx) {
  const query = ctx.program.query;
  const names = new Set();
  for (const term of termsIn(query, false)) {
    if (term.kind === 'Var' && !term.name.startsWith('_$')) names.add(term.name);
  }
  const filterFalse = query.length > 1 || iterates(query);
  const body = query.map((literal, i) =>
    literal.kind === 'Expr' && !literal.negated ? { ...literal, capture: `$query${i}` } : literal);
  for (const env of evalBody(body, Env.of(ctx))) {
    const expressions = body.map(({ text, capture }) => ({
      text,
      value: capture === undefined ? true : env.lookup(capture),
    }));
    if (filterFalse && expressions.some(({ value }) => value === false)) continue;
    const bindings = Object.create(null);
    for (const name of names) {
      const value = env.lookup(name);
      if (value !== undefined) bindings[name] = value;
    }
    yield { bindings, expressions };
  }
  if (ctx.strict && ctx.builtinErrors.length > 0) throw ctx.builtinErrors[0];
}
