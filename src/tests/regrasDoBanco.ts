/**
 * Avaliador simples das regras do Realtime Database (database.rules.json) para os testes: as
 * expressões são JavaScript, então basta dar a elas `auth`, `now`, `root`, `data` e `newData`.
 * Cobre a gravação de um caminho (`.write` no caminho ou acima e `.validate` no caminho e abaixo).
 */
import rules from "../../database.rules.json";

type Json = unknown;
const parts = (path: string) => path.split("/").filter(Boolean);
const at = (tree: Json, path: string[]): Json =>
  path.reduce<Json>(
    (t, k) =>
      t && typeof t === "object" ? (t as Record<string, Json>)[k] : undefined,
    tree,
  );
const put = (tree: Json, path: string[], value: Json): Json => {
  if (!path.length) return value;
  const [k, ...rest] = path;
  const base = { ...((tree ?? {}) as Record<string, Json>) };
  const next = put(base[k], rest, value);
  if (next === null || next === undefined) delete base[k];
  else base[k] = next;
  return Object.keys(base).length ? base : undefined;
};

class Snap {
  constructor(
    private readonly tree: Json,
    private readonly path: string[],
  ) {}
  private get raw() {
    return at(this.tree, this.path);
  }
  val() {
    return this.raw ?? null;
  }
  exists() {
    return this.raw !== undefined && this.raw !== null;
  }
  child(p: string) {
    return new Snap(this.tree, [...this.path, ...parts(p)]);
  }
  parent() {
    return new Snap(this.tree, this.path.slice(0, -1));
  }
  hasChild(p: string) {
    return this.child(p).exists();
  }
  hasChildren(keys: string[]) {
    return keys.every((k) => this.hasChild(k));
  }
  isString() {
    return typeof this.raw === "string";
  }
  isNumber() {
    return typeof this.raw === "number";
  }
  isBoolean() {
    return typeof this.raw === "boolean";
  }
}

type Node = Record<string, unknown>;

/** `uid` pode gravar `value` (null apaga) em `path`, com o banco em `db`? */
export function canWrite(
  db: Json,
  uid: string | null,
  path: string,
  value: Json,
  now = 1_000,
): boolean {
  const keys = parts(path);
  const after = put(db, keys, value);
  const test = (expr: unknown, here: string[], vars: Record<string, string>) =>
    typeof expr === "boolean"
      ? expr
      : !!new Function(
          "auth",
          "now",
          "root",
          "data",
          "newData",
          ...Object.keys(vars),
          // `.matches` é o único método de texto das regras que o JavaScript não tem.
          `return (${String(expr).replace(/([$\w]+(?:\.\w+\([^()]*\))*)\.matches\((\/(?:\\.|[^/])+\/)\)/g, "$2.test($1)")});`,
        )(
          uid ? { uid } : null,
          now,
          new Snap(db, []),
          new Snap(db, here),
          new Snap(after, here),
          ...Object.values(vars),
        );
  const down = (node: Node, key: string, vars: Record<string, string>) => {
    if (key in node) return node[key] as Node;
    const wild = Object.keys(node).find((k) => k.startsWith("$"));
    if (!wild) return undefined;
    vars[wild] = key;
    return node[wild] as Node;
  };
  let node: Node | undefined = rules.rules as Node;
  const vars: Record<string, string> = {};
  let allowed = false;
  for (let i = 0; i <= keys.length && node; i++) {
    if (".write" in node)
      allowed ||= test(node[".write"], keys.slice(0, i), vars);
    if (i < keys.length) node = down(node, keys[i], vars);
  }
  if (!allowed) return false;
  const valid = (
    n: Node | undefined,
    here: string[],
    v: Record<string, string>,
  ): boolean => {
    const mine = at(after, here);
    if (!n || mine === undefined || mine === null) return true;
    if (".validate" in n && !test(n[".validate"], here, v)) return false;
    return typeof mine !== "object"
      ? true
      : Object.keys(mine).every((k) => {
          const own = { ...v };
          return valid(down(n, k, own), [...here, k], own);
        });
  };
  return value === null || valid(node, keys, vars);
}
