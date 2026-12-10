# L004-modules

The `modules` stage creates the data rule tree, including empty packages, and adds rule definitions in module filename order. `treeNodeAt(tree, path)` reads a ground path. Numeric segments are keyed by their spelling.

The stage resolves package-local rule names and sets each call's target using the builtin catalogue and function rule sets. It checks reserved root-document names in modules. The remaining compiler stages are owned by their respective leaves.
