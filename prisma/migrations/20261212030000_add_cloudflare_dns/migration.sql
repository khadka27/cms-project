-- CreateEnum
CREATE TYPE "dns_status" AS ENUM ('NONE', 'PENDING', 'WILDCARD', 'ACTIVE', 'FAILED');

-- AlterEnum
ALTER TYPE "deployment_job_type" ADD VALUE IF NOT EXISTS 'RETRY_DNS';

-- AlterTable
ALTER TABLE "product_deployments"
  ADD COLUMN IF NOT EXISTS "dnsStatus" "dns_status" NOT NULL DEFAULT 'NONE',
  ADD COLUMN IF NOT EXISTS "cloudflareRecordId" TEXT,
  ADD COLUMN IF NOT EXISTS "cloudflareManaged" BOOLEAN NOT NULL DEFAULT false,
  ADD COLUMN IF NOT EXISTS "dnsProxied" BOOLEAN NOT NULL DEFAULT true,
  ADD COLUMN IF NOT EXISTS "dnsError" TEXT,
  ADD COLUMN IF NOT EXISTS "dnsVerifiedAt" TIMESTAMP(3);

-- AlterTable
ALTER TABLE "product_deployment_settings"
  ADD COLUMN IF NOT EXISTS "dnsMode" TEXT NOT NULL DEFAULT 'WILDCARD_OR_API',
  ADD COLUMN IF NOT EXISTS "cloudflareProxied" BOOLEAN NOT NULL DEFAULT true;
