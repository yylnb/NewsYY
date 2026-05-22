import { getPrismaClient } from "../db/prisma.ts";
import { runCollection } from "../services/collection.ts";

try {
  const sourceId = process.argv.find((arg) => arg.startsWith("--source-id="))?.replace("--source-id=", "");
  const result = await runCollection({ sourceId });
  console.log(JSON.stringify(result, null, 2));
} finally {
  await getPrismaClient().$disconnect();
}

