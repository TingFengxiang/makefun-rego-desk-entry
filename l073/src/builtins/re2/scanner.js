import { CODES, regoError } from '../../core/errors.js';

export class Scanner {
  constructor(source) {
    this.source = source;
    this.pos = 0;
  }

  take() {
    if (this.pos === this.source.length) return '';
    const char = String.fromCodePoint(this.source.codePointAt(this.pos));
    this.pos += char.length;
    return char;
  }

  eat(token) {
    if (!this.source.startsWith(token, this.pos)) return false;
    this.pos += token.length;
    return true;
  }

  fail(reason, start = 0, end = this.pos) {
    const fragment = this.source.slice(start, end);
    throw regoError(CODES.evalBuiltin, 'error parsing regexp: ' + reason + ': `' + fragment + '`');
  }
}
