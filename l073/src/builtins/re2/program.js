// Thread a continuation (the next instruction index) backwards through the
// syntax tree. Each split's first edge is the one the Pike VM should try first.
export function program(root) {
  const code = [{ op: 'match' }];
  const emit = inst => code.push(inst) - 1;

  function split(body, exit, lazy) {
    return lazy ? { op: 'split', first: exit, second: body } : { op: 'split', first: body, second: exit };
  }

  function repeat(node, next) {
    const { min, max, body, lazy } = node;
    let head = next;
    let required = min;
    if (max === Infinity) {
      const loop = emit(null);
      const entry = compile(body, loop);
      code[loop] = split(entry, next, lazy);
      if (min > 0) {
        head = entry;
        required--;
      } else {
        // For a nullable star, enter (body+)? through its own split. A first
        // empty iteration can then reach the exit carrying its captures.
        head = body.nullable ? emit(split(entry, next, lazy)) : loop;
      }
    } else {
      for (let count = min; count < max; count++) {
        head = emit(split(compile(body, head), next, lazy));
      }
    }
    for (let count = 0; count < required; count++) head = compile(body, head);
    return head;
  }

  function compile(node, next) {
    switch (node.kind) {
      case 'rune': return emit({ op: 'rune', test: node.test, next });
      case 'assert': return emit({ op: 'assert', at: node.at, next });
      case 'capture': {
        const slot = 2 * node.group;
        const end = emit({ op: 'save', slot: slot + 1, next });
        return emit({ op: 'save', slot, next: compile(node.body, end) });
      }
      case 'repeat': return repeat(node, next);
      case 'sequence': return node.children.reduceRight((tail, child) => compile(child, tail), next);
      case 'choice': {
        const branches = node.children.map(child => compile(child, next));
        return branches.reduceRight((second, first) => emit({ op: 'split', first, second }));
      }
      default: return next;
    }
  }

  return { code, entry: compile(root, 0) };
}
