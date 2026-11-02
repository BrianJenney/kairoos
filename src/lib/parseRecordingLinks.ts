export function parseRecordingLinks(raw: FormDataEntryValue | null) {
  return String(raw ?? "")
    .split(/[\n,]/)
    .map((link) => link.trim())
    .filter(Boolean);
}
