# L079-glob

`glob.match` matches the whole value by Unicode code point. `*` and `?` stop
where a delimiter string begins, and `**` can consume those code points.
Character lists, ranges, and literals can match delimiters. Brace alternatives
can nest and can include empty branches. Character classes support both `!`
and `^` for negation, a leading literal `]`, and backslash escapes.

The Rego builtin follows the public OPA fixtures. An empty delimiter array
defaults to `.` and `null` allows wildcards to cross every character.
Nonempty arrays also support multi-character delimiters. The JavaScript helper
`compileGlob(pattern, delimiters)` uses the delimiter strings supplied to it,
so `compileGlob(pattern, [])` has no delimiters. Its returned `test(value)`
method can be called repeatedly. [OPA v1.23.0 source](https://raw.githubusercontent.com/open-policy-agent/opa/v1.23.0/v1/topdown/glob.go)

Compilation produces a list of instructions for literals, wildcards, classes,
and branches. The matcher tracks reachable instructions at each code-point
position. Each instruction is visited at most once per position, including
when alternatives or wildcard runs converge. Syntax errors report UTF-8 byte
offsets. `glob.quote_meta` escapes `*`, `?`, `[`, `]`, `{`, `}`, and `\`.
[Gobwas glob source](https://raw.githubusercontent.com/gobwas/glob/v1.1.0/glob.go)
