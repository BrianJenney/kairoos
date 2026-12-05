"use server";

import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { directory, type Directory } from "@/lib/directory";
import { refreshDirectory, saveDirectory } from "@/lib/directoryStore";
import {
  DirectoryEditError,
  removeCallerMatch,
  removeOffer,
  setCallerMatch,
  updateSettings,
  upsertOffer,
} from "@/lib/directoryEdits";
import { requireAdminCaller } from "@/lib/requireAdminCaller";

function field(formData: FormData, name: string): string {
  return String(formData.get(name) ?? "");
}

async function edit(change: (current: Directory) => Directory, done: string) {
  await requireAdminCaller();
  await refreshDirectory({ force: true });

  let next: Directory | null = null;
  let problem: string | null = null;
  try {
    next = change(directory());
  } catch (error) {
    if (!(error instanceof DirectoryEditError)) throw error;
    problem = error.message;
  }
  if (next) await saveDirectory(next);

  revalidatePath("/admin/directory");
  revalidatePath("/admin");
  const query = problem ? `error=${encodeURIComponent(problem)}` : `saved=${encodeURIComponent(done)}`;
  redirect(`/admin/directory?${query}`);
}

export async function saveClient(formData: FormData) {
  const name = field(formData, "canonical").trim();
  await edit(
    (current) =>
      upsertOffer(current, {
        key: field(formData, "key"),
        canonical: name,
        aliases: field(formData, "aliases"),
        emails: field(formData, "emails"),
        domains: field(formData, "domains"),
      }),
    `Saved ${name}.`,
  );
}

export async function deleteClient(formData: FormData) {
  await edit((current) => removeOffer(current, field(formData, "key")), "Client removed.");
}

export async function saveCallerMatch(formData: FormData) {
  await edit(
    (current) => setCallerMatch(current, field(formData, "typed"), field(formData, "rosterEmail")),
    "Caller match saved.",
  );
}

export async function deleteCallerMatch(formData: FormData) {
  await edit((current) => removeCallerMatch(current, field(formData, "typed")), "Caller match removed.");
}

export async function saveSettings(formData: FormData) {
  await edit(
    (current) =>
      updateSettings(current, {
        pilotOfferKey: field(formData, "pilotOfferKey"),
        eodForms: field(formData, "eodForms"),
        handoffForms: field(formData, "handoffForms"),
        playerFormId: field(formData, "playerFormId"),
        playerOfferKey: field(formData, "playerOfferKey"),
      }),
    "Settings saved.",
  );
}
