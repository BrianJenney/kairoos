import { PrismaNeon } from "@prisma/adapter-neon";
import { PrismaClient } from "../src/generated/prisma/client";

const adapter = new PrismaNeon({ connectionString: process.env.DATABASE_URL });
const prisma = new PrismaClient({ adapter });

const email = process.argv[2];
if (!email) {
  console.error("Usage: tsx scripts/make-admin.ts <email>");
  process.exit(1);
}

async function main() {
  const caller = await prisma.caller.upsert({
    where: { email },
    create: {
      name: email,
      email,
      role: "ADMIN",
      clerkUserId: `pending:${email}`,
    },
    update: { role: "ADMIN" },
  });
  console.log("Admin set:", caller.email, caller.role, caller.clerkUserId);
}

main().finally(() => prisma.$disconnect());
