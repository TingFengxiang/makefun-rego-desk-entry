# L002-lexer

`tokenize(text)` produces tokens and comments in source order. Token offsets are JavaScript string offsets for source slicing. Lines and columns are one-based and columns count code points. Comments preserve the text after the hash, with terminal carriage returns removed.

Quoted strings use the shared JSON decoder. Raw strings retain their contents, and numeric tokens retain their exact decimal spelling in a `RegoNumber`. The parser handles the minus token and contextual keyword names.

A registered lexeme receives the scanner with `source`, `offset`, `peek()`, `advance()`, `mark()`, `token()` and `fail()`. The mark records the token's start, line, column, and newline flag.
