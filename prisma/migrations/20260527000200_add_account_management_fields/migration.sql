ALTER TABLE "User"
ADD COLUMN "displayName" TEXT,
ADD COLUMN "subscriptionActivatedAt" TIMESTAMP(3);

UPDATE "User"
SET "subscriptionActivatedAt" = CURRENT_TIMESTAMP
WHERE "subscriptionStatus" = 'active'
  AND "subscriptionActivatedAt" IS NULL;
