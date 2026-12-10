# L006-result

`jsonOf(value)` emits exact number text, set members in Rego order, and object keys in Unicode code point order. Non-string keys are rendered as JSON inside the key string, with Go's JSON escapes used for that inner encoding.

`resultSet(rows)` emits canonical JSON, omits empty bindings and expression locations, and sorts the encoded rows by code point without changing expression order or row multiplicity.
