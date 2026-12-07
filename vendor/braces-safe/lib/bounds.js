'use strict';

const MAX_DEPTH = 128;
const MAX_NODES = 65536;

exports.checkPattern = input => {
  let depth = 0;
  for (let index = 0; index < input.length; index++) {
    const character = input[index];
    if (character === '\\') { index++; continue; }
    if (character === '{' || character === '(') {
      if (++depth > MAX_DEPTH) throw new RangeError('Brace pattern nesting exceeds safety limit');
    } else if (character === '}' || character === ')') depth = Math.max(0, depth - 1);
  }
};

// Public helpers also accept an AST. Validate it iteratively before any upstream
// recursive walker; parent/prev links are intentionally not traversed.
exports.checkAst = ast => {
  const queue = [{ node: ast, depth: 0 }];
  const visited = new Set();
  while (queue.length) {
    const { node, depth } = queue.pop();
    if (!node || typeof node !== 'object') continue;
    if (visited.has(node)) throw new RangeError('Cyclic or shared brace AST is unsupported');
    visited.add(node);
    if (depth > MAX_DEPTH || visited.size > MAX_NODES) throw new RangeError('Brace AST exceeds safety limit');
    if (Array.isArray(node.nodes)) for (const child of node.nodes) queue.push({ node: child, depth: depth + 1 });
  }
};
