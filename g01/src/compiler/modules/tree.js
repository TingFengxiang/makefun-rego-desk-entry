import { arrayOf, isNumber, keyOf, objectOf, setOf } from '../../core/value.js';

function segmentKey(value) {
  return isNumber(value) ? value.text : keyOf(value);
}

export function treeNodeAt(tree, path) {
  let node = tree ?? undefined;
  for (const key of path) node = node?.children.get(segmentKey(key));
  return node;
}

export function newNode(key, path) {
  return { key, path, children: new Map(), rules: null };
}

export function ensurePath(root, path) {
  let node = root;
  for (const key of path) {
    const spelling = segmentKey(key);
    if (!node.children.has(spelling)) node.children.set(spelling, newNode(key, [...node.path, key]));
    node = node.children.get(spelling);
  }
  return node;
}

function groundItems(items) {
  const values = items.map(groundValue);
  return values.includes(undefined) ? undefined : values;
}

function groundValue(term) {
  switch (term.kind) {
    case 'Scalar': return term.value;
    case 'ArrayTerm': {
      const values = groundItems(term.items);
      return values === undefined ? undefined : arrayOf(values);
    }
    case 'SetTerm': {
      const values = groundItems(term.items);
      return values === undefined ? undefined : setOf(values);
    }
    case 'ObjectTerm': {
      const entries = term.entries.map(groundItems);
      return entries.includes(undefined) ? undefined : objectOf(entries);
    }
    default: return undefined;
  }
}

export function groundPath(path) {
  const prefix = [];
  for (const term of path) {
    const value = groundValue(term);
    if (value === undefined) break;
    prefix.push(value);
  }
  return prefix;
}
