import { prisma } from "@/lib/prisma";
import { parseDirectory, setStoredDirectory, type Directory } from "@/lib/directory";

const KEY = "directory";
const FRESH_FOR_MS = 30_000;

let loadedAt = 0;

const CREATE_TABLE = `CREATE TABLE IF NOT EXISTS "AppSetting" (
  "key" TEXT NOT NULL,
  "value" JSONB NOT NULL,
  "updatedAt" TIMESTAMP(3) NOT NULL,
  CONSTRAINT "AppSetting_pkey" PRIMARY KEY ("key")
)`;

export async function refreshDirectory(options: { force?: boolean } = {}): Promise<void> {
  if (!options.force && Date.now() - loadedAt < FRESH_FOR_MS) return;
  try {
    const row = await prisma.appSetting.findUnique({ where: { key: KEY } });
    setStoredDirectory(row ? parseDirectory(JSON.stringify(row.value)) : null);
    loadedAt = Date.now();
  } catch (error) {
    console.error("Could not load the client directory from the database; using KAIROOS_DIRECTORY.", error);
  }
}

export async function saveDirectory(next: Directory): Promise<void> {
  const checked = parseDirectory(JSON.stringify(next));
  const value = JSON.parse(JSON.stringify(checked));
  await prisma.$executeRawUnsafe(CREATE_TABLE);
  await prisma.appSetting.upsert({
    where: { key: KEY },
    create: { key: KEY, value },
    update: { value },
  });
  setStoredDirectory(checked);
  loadedAt = Date.now();
}
