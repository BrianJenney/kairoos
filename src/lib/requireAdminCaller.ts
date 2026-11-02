import { getCallerForCurrentUser } from "@/lib/getCallerForCurrentUser";

export async function requireAdminCaller() {
  const caller = await getCallerForCurrentUser();
  if (!caller || caller.role !== "ADMIN") {
    throw new Error("Admin access required.");
  }
  return caller;
}
