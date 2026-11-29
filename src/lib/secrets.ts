import { timingSafeEqual } from "node:crypto";

/** Missing, blank, or mismatched secrets never authorize. Comparison does not leak the secret through a short-circuit on equal lengths. */
export function secretsMatch(provided: string | null | undefined, configured: string | undefined): boolean {
  const expected = configured?.trim() ?? "";
  const got = provided?.trim() ?? "";
  if (!expected || !got) return false;
  const left = Buffer.from(got);
  const right = Buffer.from(expected);
  if (left.length !== right.length) return false;
  return timingSafeEqual(left, right);
}

export function bearerToken(header: string | null): string | null {
  if (!header) return null;
  const match = /^Bearer\s+(\S+)\s*$/i.exec(header);
  return match?.[1] ?? null;
}
