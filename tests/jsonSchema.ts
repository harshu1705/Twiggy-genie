// A tiny JSON-Schema checker, just enough to prove our hand-written output schemas tell the truth.
type S = Record<string, unknown>;

export function validate(schema: S, value: unknown, path = "$"): string[] {
  const errs: string[] = [];
  if (Array.isArray(schema.anyOf)) {
    const ok = (schema.anyOf as S[]).some((s) => validate(s, value, path).length === 0);
    return ok ? [] : [`${path}: matches none of anyOf`];
  }
  const t = schema.type as string | undefined;
  const isInt = typeof value === "number" && Number.isInteger(value);
  const typeOk =
    t === undefined ||
    (t === "string" && typeof value === "string") ||
    (t === "integer" && isInt) ||
    (t === "number" && typeof value === "number" && Number.isFinite(value)) ||
    (t === "boolean" && typeof value === "boolean") ||
    (t === "null" && value === null) ||
    (t === "array" && Array.isArray(value)) ||
    (t === "object" && typeof value === "object" && value !== null && !Array.isArray(value));
  if (!typeOk) return [`${path}: expected ${t}, got ${value === null ? "null" : Array.isArray(value) ? "array" : typeof value}`];
  if (schema.enum && !(schema.enum as unknown[]).includes(value)) errs.push(`${path}: not in enum`);
  if (typeof value === "number") {
    if (typeof schema.minimum === "number" && value < schema.minimum) errs.push(`${path}: below minimum`);
    if (typeof schema.maximum === "number" && value > schema.maximum) errs.push(`${path}: above maximum`);
  }
  if (t === "array") (value as unknown[]).forEach((v, i) => errs.push(...validate((schema.items ?? {}) as S, v, `${path}[${i}]`)));
  if (t === "object") {
    const o = value as Record<string, unknown>;
    const props = (schema.properties ?? {}) as Record<string, S>;
    for (const r of (schema.required ?? []) as string[]) if (!(r in o)) errs.push(`${path}.${r}: required but missing`);
    for (const [k, v] of Object.entries(o)) {
      if (props[k]) errs.push(...validate(props[k], v, `${path}.${k}`));
      else if (schema.additionalProperties === false) errs.push(`${path}.${k}: unexpected property`);
    }
  }
  return errs;
}
