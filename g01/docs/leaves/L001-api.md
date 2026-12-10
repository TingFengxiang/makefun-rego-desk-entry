# L001-api

`rego(options)` parses the modules and query, runs the registered compiler stages, and reads data and input with the shared exact JSON reader. Every call creates its own context. Missing data is an empty object and missing input is undefined.

Query evaluation captures each expression's value during evaluation, so serialization can use the successful branch without repeating builtin calls or reference walks. A solitary non-iterating expression can capture `false`. A conjunction or a query that iterates filters false captures. Strict mode raises the first collected builtin error after iteration.

`test/L001-api.js` exercises the public entry point and `test/L005-eval.js` exercises strict errors with test-registered builtin implementations.
