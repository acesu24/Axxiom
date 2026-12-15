// Expressions are arithmetic only. No property access, user functions or host evaluation.
type Lookup = (name: string) => number;
type Term = (lookup: Lookup) => number;
const functions = new Map<string, [number, (...args: number[]) => number]>([
  ["sin",[1,Math.sin]], ["cos",[1,Math.cos]], ["tan",[1,Math.tan]],
  ["asin",[1,Math.asin]], ["acos",[1,Math.acos]], ["atan",[1,Math.atan]],
  ["abs",[1,Math.abs]], ["sqrt",[1,Math.sqrt]], ["log",[1,Math.log]],
  ["exp",[1,Math.exp]], ["floor",[1,Math.floor]], ["ceil",[1,Math.ceil]],
  ["round",[1,Math.round]], ["sign",[1,Math.sign]],
  ["min",[2,Math.min]], ["max",[2,Math.max]], ["atan2",[2,Math.atan2]],
  ["hypot",[2,Math.hypot]], ["pow",[2,Math.pow]],
]);

function finite(n: number) {
  if (!Number.isFinite(n) || Math.abs(n) > 1e15) throw new Error("Undefined or out-of-range arithmetic.");
  return n;
}

export type MathNode={token:string;children:MathNode[]};
type Parsed={term:Term;tree:MathNode};
const cache = new Map<string, Parsed>();
export function compileExpression(source:string):Term{return parseExpression(source).term}
export function expressionTree(source:string):MathNode{return structuredClone(parseExpression(source).tree)}
function parseExpression(source:string):Parsed {
  const cached = cache.get(source);
  if (cached) return cached;
  if (!source.length || source.length > 192) throw new Error("Invalid expression length.");
  const tokens = source.match(/(?:\d+(?:\.\d*)?|\.\d+)(?:[eE][+-]?\d+)?|[A-Za-z][A-Za-z0-9_]*|[^\s]/g) ?? [];
  if (tokens.length > 96) throw new Error("Expression too complex.");
  let pos = 0;
  function expect(token: string) {
    if (tokens[pos++] !== token) throw new Error("Expected " + token + " in " + source);
  }
  function parse(min: number): Parsed {
    const token = tokens[pos++];
    let tree:MathNode={token,children:[]};
    let left: Term;
    if (token === "(") {
      const group=parse(0);
      left=group.term;
      tree.children.push(group.tree);
      expect(")");
    } else if (token === "-" || token === "+") {
      const unary=parse(3);
      tree.children.push(unary.tree);
      const operand=unary.term;
      left = get => token === "-" ? -operand(get) : operand(get);
    } else if (token && /^[.0-9]/.test(token)) {
      const value = finite(Number(token));
      left = () => value;
    } else if (token === "pi" || token === "π") {
      left = () => Math.PI;
    } else if (token && /^[A-Za-z]/.test(token)) {
      if (tokens[pos] !== "(") left = get => finite(get(token));
      else {
        const fn = functions.get(token);
        if (!fn) throw new Error("Unknown function " + token);
        pos++;
        const args = [parse(0)];
        if (fn[0] === 2) { expect(","); args.push(parse(0)); }
        expect(")");
        tree.children=args.map(arg=>arg.tree);
        left = get => finite(fn[1](...args.map(arg => arg.term(get))));
      }
    } else throw new Error("Expected a number or parameter in " + source);
    while (pos < tokens.length) {
      const op = tokens[pos];
      const precedence = op === "^" ? 4 : op === "*" || op === "/" ? 2 : op === "+" || op === "-" ? 1 : -1;
      if (precedence < min) break;
      pos++;
      const right=parse(precedence + (op === "^" ? 0 : 1));
      tree={token:op,children:[tree,right.tree]};
      const a: Term = left, b = right.term;
      left = get => {
        const x = a(get), y = b(get);
        return finite(op === "+" ? x+y : op === "-" ? x-y : op === "*" ? x*y : op === "/" ? x/y : x**y);
      };
    }
    return {term:left,tree};
  }
  const term = parse(0);
  if (pos !== tokens.length) throw new Error("Unexpected token in " + source);
  if (cache.size >= 512) cache.delete(cache.keys().next().value!);
  cache.set(source,term);
  return term;
}
