# L005-eval

The evaluator registers the scalar, variable, reference, call, and expression nodes and the variable matcher. It walks each branch lazily and uses persistent environments. `evalArgs(terms, env)` enumerates argument tuples left to right. `dataAt(path, env)` walks a ground data path.

Base-data access uses storage path semantics. Input, local values, and rule values use Rego value lookup. The rule, extent, and merge registrations provide virtual document behavior. Builtin output arguments use the shared matcher. Operand and builtin errors are collected on the context, where the query entry point can apply the strict switch.
