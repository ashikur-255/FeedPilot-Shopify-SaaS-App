import { PrismaClient } from "@prisma/client";
import { AUDIT_RULES_CATALOG } from "../app/services/audit/rules-catalog";

const prisma = new PrismaClient();

async function main() {
  for (const rule of AUDIT_RULES_CATALOG) {
    await prisma.auditRule.upsert({
      where: { code: rule.code },
      update: {
        domain: rule.domain,
        severity: rule.severity,
        requirementType: rule.requirementType,
        title: rule.title,
        description: rule.description,
        sourceUrl: rule.sourceUrl ?? null,
        autoFixable: rule.autoFixable,
      },
      create: {
        code: rule.code,
        domain: rule.domain,
        severity: rule.severity,
        requirementType: rule.requirementType,
        title: rule.title,
        description: rule.description,
        sourceUrl: rule.sourceUrl ?? null,
        autoFixable: rule.autoFixable,
      },
    });
  }

  const count = await prisma.auditRule.count();
  console.info(`Seeded ${count} AuditRule definitions into PostgreSQL.`);
}

main()
  .catch((error) => {
    console.error(error);
    process.exit(1);
  })
  .finally(async () => {
    await prisma.$disconnect();
  });
