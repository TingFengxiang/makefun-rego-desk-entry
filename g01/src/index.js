import './modules.js';

import { queryRows } from './api/query.js';
import { compileProgram } from './core/compile.js';
import { Context } from './core/env.js';
import { parseJSON } from './core/json.js';
import { EMPTY_OBJECT } from './core/value.js';
import { parseModule, parseQuery } from './parser/parser.js';
import { resultSet } from './result.js';

export { RegoError } from './core/errors.js';

export function rego({ modules = [], data, input, query, strict = false }) {
  const program = compileProgram(modules.map(parseModule), parseQuery(query));
  const ctx = new Context({
    program,
    data: data === undefined ? EMPTY_OBJECT : parseJSON(data),
    input: input === undefined ? undefined : parseJSON(input),
    strict,
  });
  return resultSet(queryRows(ctx));
}
