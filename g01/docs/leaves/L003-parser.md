# L003-parser

`parseModule(text, index)` builds the module, package, imports, rules, and else chains. Rule heads retain their reference segments and any partial-object key. Rules carry their source line and module index for downstream diagnostics.

`parseQuery(text)` parses literals and their source spans. The parser uses precedence climbing for term operators and the syntax registry for constructs owned by other leaves. Registry callbacks receive the parser at the token they own and can restore the cursor and wildcard counter with `mark()` and `reset()`.
