import { currentUser } from "@clerk/nextjs/server";
import { prisma } from "@/lib/prisma";
import { refreshDirectory } from "@/lib/directoryStore";

export async function getCallerForCurrentUser() {
  await refreshDirectory();
  const user = await currentUser();
  if (!user) return null;

  const existingByClerkId = await prisma.caller.findUnique({
    where: { clerkUserId: user.id },
  });
  if (existingByClerkId) return existingByClerkId;

  // Only a verified primary email may claim a pre-registered caller/client/admin record.
  const primary = user.emailAddresses.find(
    (emailAddress) => emailAddress.id === user.primaryEmailAddressId,
  );
  if (!primary || primary.verification?.status !== "verified") return null;

  const existingByEmail = await prisma.caller.findFirst({
    where: { email: { equals: primary.emailAddress, mode: "insensitive" } },
  });
  if (!existingByEmail) return null;

  return prisma.caller.update({
    where: { id: existingByEmail.id },
    data: { clerkUserId: user.id },
  });
}
