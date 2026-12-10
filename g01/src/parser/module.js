import { LOGIC_KEYWORDS } from '../core/syntax.js';

function refOf(head, path = [], text = head.text) {
  return head.kind === 'Ref' ? head : { kind: 'Ref', text, head, path };
}

function packageRef(p) {
  const name = p.name();
  const ref = refOf(p.parseRef(name));
  if (ref.path.some(({ kind, value }) => kind !== 'Scalar' || typeof value !== 'string')) {
    return p.fail('a package path must consist of names or strings');
  }
  const head = { kind: 'Var', text: '', name: 'data' };
  const first = { kind: 'Scalar', text: name.text, value: name.name };
  return refOf(head, [first, ...ref.path], ref.text);
}

function parseImport(p) {
  const start = p.expect('import');
  const path = refOf(p.parseRef(p.name()));
  if (!['data', 'input', 'future', 'rego'].includes(path.head.name)) return p.fail('invalid import root');
  if (path.path.some(({ kind, value }) => kind !== 'Scalar' || typeof value !== 'string')) {
    return p.fail('invalid import path');
  }
  const alias = p.accept('as') ? p.expect('ident').value : null;
  const spelling = [path.head.name, ...path.path.map((segment) => segment.value)].join('.');
  if (spelling === 'rego.v2') {
    for (const word of LOGIC_KEYWORDS) if (!p.logic.includes(word)) p.logic.push(word);
  } else {
    for (const word of LOGIC_KEYWORDS) {
      if (spelling === `future.keywords.${word}` && !p.logic.includes(word)) p.logic.push(word);
    }
  }
  return { kind: 'Import', text: p.text(start), path, alias };
}

function ground(term, allowComprehensions = false) {
  switch (term.kind) {
    case 'Scalar': return true;
    case 'ArrayTerm':
    case 'SetTerm': return term.items.every((item) => ground(item, allowComprehensions));
    case 'ObjectTerm': return term.entries.every((pair) => pair.every((item) => ground(item, allowComprehensions)));
    case 'ArrayCompr':
    case 'SetCompr':
    case 'ObjectCompr': return allowComprehensions;
    default: return false;
  }
}

function readHead(p) {
  const head = p.name();
  const ref = refOf(p.parseRef(head, true));
  const args = p.at('(') ? p.parseArgs() : null;
  const contains = p.at('contains') && !p.atName() ? p.next() : null;
  if (contains && args !== null) return p.fail('a function cannot use contains');
  if (contains) {
    const key = p.parseTerm();
    const kind = ref.path.every((term) => ground(term)) ? 'set' : 'ref';
    return { kind, ref, args, key, value: null, assign: false };
  }
  const operator = p.accept(':=') ?? p.accept('=');
  const value = operator === null ? null : p.parseTerm();
  const nonGround = ref.path.findIndex((term) => !ground(term));
  let key = null;
  let kind = 'complete';
  if (args !== null) {
    kind = 'function';
  } else if (nonGround !== -1) {
    if (nonGround < ref.path.length - 1) {
      kind = 'ref';
    } else {
      kind = 'object';
      key = ref.path.at(-1);
    }
  }
  return { kind, ref, args, key, value, assign: operator?.value === ':=' };
}

function ruleBody(p) {
  if (!p.at('if') || p.atName()) return [];
  p.next();
  return p.accept('{') ? p.parseBody('}') : [p.parseLiteral()];
}

function readElse(p, original) {
  const start = p.expect('else');
  const operator = p.accept(':=') ?? p.accept('=');
  const value = operator === null ? null : p.parseTerm();
  if (!p.at('if') && operator === null) return p.fail('expected a value or if after else');
  const body = ruleBody(p);
  if (p.at('{')) return p.fail('expected if before else body');
  const text = p.text(start);
  const rule = { ...original, text, line: start.line, value, body, assign: operator?.value === ':=' };
  rule.else = p.at('else') && !p.atName() ? readElse(p, original) : null;
  return rule;
}

function validateDefault(p, head, hasBody) {
  if (hasBody || !['complete', 'function'].includes(head.kind) || (head.value !== null && !ground(head.value, true))) {
    return p.fail('invalid default rule');
  }
  const names = new Set();
  for (const term of head.args ?? []) {
    if (term.kind !== 'Var' || names.has(term.name)) return p.fail('invalid default rule argument');
    names.add(term.name);
  }
}

function parseRule(p, index) {
  const start = p.peek();
  const isDefault = p.at('default') && !p.atName();
  if (isDefault) p.next();
  const head = readHead(p);
  const hasBody = p.at('if') && !p.atName();
  if (isDefault) validateDefault(p, head, hasBody);
  const body = ruleBody(p);
  const rule = { ...head, text: p.text(start), default: isDefault, body, else: null, line: start.line, module: index };
  if (!isDefault && !hasBody && head.value === null && head.key === null && head.args === null &&
      head.ref.path.length < 2) {
    return p.fail('expected a rule value or body');
  }
  if (!hasBody && head.kind === 'object' && head.value === null) return p.fail('expected contains or if');
  if (p.at('else') && !p.atName()) {
    if (isDefault || !['complete', 'function'].includes(head.kind)) return p.fail('unexpected else');
    rule.else = readElse(p, rule);
    rule.text = p.text(start);
  }
  return rule;
}

export function moduleOf(p, index) {
  const start = p.expect('package');
  const pkg = packageRef(p);
  const imports = [];
  while (p.at('import') && !p.atName()) imports.push(parseImport(p));

  const rules = [];
  while (!p.at('eof')) rules.push(parseRule(p, index));
  return { kind: 'Module', text: p.text(start), package: pkg, imports, rules, logic: p.logic, comments: p.comments };
}
