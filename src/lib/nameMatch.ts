export function normalizeName(value: string): string {
  return value
    .trim()
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, " ")
    .replace(/\s+/g, " ")
    .trim();
}

export function matchByName<T extends { name: string }>(
  items: T[],
  raw: string | null | undefined,
): T | "ambiguous" | null {
  if (!raw?.trim()) return null;
  const needle = normalizeName(raw);
  if (!needle) return null;

  const exact = items.filter((item) => normalizeName(item.name) === needle);
  if (exact.length === 1) return exact[0];
  if (exact.length > 1) return "ambiguous";

  if (needle.length < 3) return null;
  const partial = items.filter((item) => {
    const name = normalizeName(item.name);
    return name.includes(needle) || needle.includes(name);
  });
  if (partial.length === 1) return partial[0];
  if (partial.length > 1) return "ambiguous";
  return null;
}
