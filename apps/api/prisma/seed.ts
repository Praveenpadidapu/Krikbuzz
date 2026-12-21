import "dotenv/config";
import bcrypt from "bcryptjs";
import { PrismaClient, MatchStatus, UserRole } from "@prisma/client";

const prisma = new PrismaClient();

async function main() {
  const adminEmail = (process.env.SEED_ADMIN_EMAIL || "admin@krikbuzz.live").toLowerCase();
  const adminPassword = process.env.SEED_ADMIN_PASSWORD || "Admin@12345";
  const fanEmail = (process.env.SEED_FAN_EMAIL || "fan@krikbuzz.live").toLowerCase();
  const fanPassword = process.env.SEED_FAN_PASSWORD || "Fan@12345";

  const adminHash = await bcrypt.hash(adminPassword, 10);
  const fanHash = await bcrypt.hash(fanPassword, 10);

  await prisma.user.upsert({
    where: { email: adminEmail },
    update: {},
    create: {
      email: adminEmail,
      passwordHash: adminHash,
      name: "Match Admin",
      role: UserRole.admin,
    },
  });

  await prisma.user.upsert({
    where: { email: fanEmail },
    update: {},
    create: {
      email: fanEmail,
      passwordHash: fanHash,
      name: "Demo Fan",
      role: UserRole.fan,
    },
  });

  await prisma.match.upsert({
    where: { id: "demo" },
    update: {},
    create: {
      id: "demo",
      title: "India vs Australia — Live Demo T20",
      teamA: "India",
      teamB: "Australia",
      status: MatchStatus.live,
      innings: 1,
      oversLimit: 20,
      lastSeq: 0,
      cycle: 1,
    },
  });

  console.log("Seed complete: demo match, admin user, and fan user are ready.");
}

main()
  .catch((error) => {
    console.error("Seed failed:", error);
    process.exit(1);
  })
  .finally(async () => {
    await prisma.$disconnect();
  });
