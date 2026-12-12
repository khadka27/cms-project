-- CreateEnum
CREATE TYPE "deployment_status" AS ENUM ('DRAFT', 'QUEUED', 'VALIDATING', 'EXTRACTING', 'DEPLOYING', 'SSL_PENDING', 'DEPLOYED', 'FAILED', 'ROLLED_BACK');

-- CreateEnum
CREATE TYPE "ssl_status" AS ENUM ('NONE', 'PENDING', 'ACTIVE', 'FAILED');

-- CreateEnum
CREATE TYPE "deployment_job_type" AS ENUM ('DEPLOY', 'REDEPLOY', 'ROLLBACK', 'RETRY_SSL', 'DELETE');

-- CreateEnum
CREATE TYPE "deployment_job_status" AS ENUM ('PENDING', 'PROCESSING', 'COMPLETED', 'FAILED', 'CANCELLED');

-- CreateEnum
CREATE TYPE "deployment_log_level" AS ENUM ('INFO', 'WARN', 'ERROR', 'SUCCESS');

-- CreateTable
CREATE TABLE "product_deployments" (
    "id" TEXT NOT NULL,
    "title" TEXT NOT NULL,
    "slug" TEXT NOT NULL,
    "subdomain" TEXT NOT NULL,
    "originalFilename" TEXT NOT NULL,
    "uploadArchivePath" TEXT NOT NULL,
    "previewPath" TEXT NOT NULL,
    "deploymentPath" TEXT NOT NULL,
    "mainHtmlFile" TEXT NOT NULL DEFAULT 'index.html',
    "detectedHtmlFiles" TEXT,
    "fileCount" INTEGER NOT NULL DEFAULT 0,
    "totalBytes" INTEGER NOT NULL DEFAULT 0,
    "deploymentUrl" TEXT NOT NULL,
    "status" "deployment_status" NOT NULL DEFAULT 'DRAFT',
    "sslStatus" "ssl_status" NOT NULL DEFAULT 'NONE',
    "sslExpiresAt" TIMESTAMP(3),
    "currentVersion" INTEGER NOT NULL DEFAULT 1,
    "lastError" TEXT,
    "price" DOUBLE PRECISION NOT NULL DEFAULT 0,
    "shortDescription" TEXT,
    "coverImage" TEXT,
    "listInProducts" BOOLEAN NOT NULL DEFAULT true,
    "subcategoryId" TEXT,
    "productId" TEXT,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,
    "deployedAt" TIMESTAMP(3),

    CONSTRAINT "product_deployments_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "product_deployment_versions" (
    "id" TEXT NOT NULL,
    "deploymentId" TEXT NOT NULL,
    "version" INTEGER NOT NULL,
    "originalFilename" TEXT NOT NULL,
    "uploadPath" TEXT NOT NULL,
    "previewPath" TEXT,
    "mainHtmlFile" TEXT NOT NULL DEFAULT 'index.html',
    "fileCount" INTEGER NOT NULL DEFAULT 0,
    "totalBytes" INTEGER NOT NULL DEFAULT 0,
    "checksum" TEXT,
    "status" "deployment_status" NOT NULL DEFAULT 'DRAFT',
    "notes" TEXT,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "deployedAt" TIMESTAMP(3),

    CONSTRAINT "product_deployment_versions_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "product_deployment_logs" (
    "id" TEXT NOT NULL,
    "deploymentId" TEXT NOT NULL,
    "version" INTEGER,
    "level" "deployment_log_level" NOT NULL DEFAULT 'INFO',
    "step" TEXT,
    "message" TEXT NOT NULL,
    "details" TEXT,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "product_deployment_logs_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "product_deployment_jobs" (
    "id" TEXT NOT NULL,
    "deploymentId" TEXT NOT NULL,
    "version" INTEGER NOT NULL,
    "jobType" "deployment_job_type" NOT NULL DEFAULT 'DEPLOY',
    "status" "deployment_job_status" NOT NULL DEFAULT 'PENDING',
    "attempts" INTEGER NOT NULL DEFAULT 0,
    "maxAttempts" INTEGER NOT NULL DEFAULT 3,
    "lockedAt" TIMESTAMP(3),
    "lockedBy" TEXT,
    "error" TEXT,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "startedAt" TIMESTAMP(3),
    "completedAt" TIMESTAMP(3),

    CONSTRAINT "product_deployment_jobs_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "product_deployment_settings" (
    "id" TEXT NOT NULL DEFAULT 'default',
    "baseDomain" TEXT NOT NULL DEFAULT 'product.nutritionalreviews.org',
    "deploymentRoot" TEXT NOT NULL DEFAULT '/var/www/fishtail-sites/product-deployments',
    "nginxSitesAvailable" TEXT NOT NULL DEFAULT '/etc/nginx/sites-available',
    "nginxSitesEnabled" TEXT NOT NULL DEFAULT '/etc/nginx/sites-enabled',
    "certbotEmail" TEXT NOT NULL DEFAULT 'reviewsnutritional@gmail.com',
    "sslMode" TEXT NOT NULL DEFAULT 'WILDCARD_OR_INDIVIDUAL',
    "wildcardCertPath" TEXT,
    "wildcardKeyPath" TEXT,
    "maxZipSizeMb" INTEGER NOT NULL DEFAULT 50,
    "maxExtractedSizeMb" INTEGER NOT NULL DEFAULT 150,
    "maxFileCount" INTEGER NOT NULL DEFAULT 1000,
    "autoListInProducts" BOOLEAN NOT NULL DEFAULT true,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "product_deployment_settings_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE UNIQUE INDEX "product_deployments_slug_key" ON "product_deployments"("slug");

-- CreateIndex
CREATE UNIQUE INDEX "product_deployments_subdomain_key" ON "product_deployments"("subdomain");

-- CreateIndex
CREATE UNIQUE INDEX "product_deployments_productId_key" ON "product_deployments"("productId");

-- CreateIndex
CREATE INDEX "product_deployments_status_idx" ON "product_deployments"("status");

-- CreateIndex
CREATE INDEX "product_deployments_createdAt_idx" ON "product_deployments"("createdAt");

-- CreateIndex
CREATE INDEX "product_deployment_versions_deploymentId_createdAt_idx" ON "product_deployment_versions"("deploymentId", "createdAt");

-- CreateIndex
CREATE UNIQUE INDEX "product_deployment_versions_deploymentId_version_key" ON "product_deployment_versions"("deploymentId", "version");

-- CreateIndex
CREATE INDEX "product_deployment_logs_deploymentId_createdAt_idx" ON "product_deployment_logs"("deploymentId", "createdAt");

-- CreateIndex
CREATE INDEX "product_deployment_jobs_status_createdAt_idx" ON "product_deployment_jobs"("status", "createdAt");

-- CreateIndex
CREATE INDEX "product_deployment_jobs_deploymentId_idx" ON "product_deployment_jobs"("deploymentId");

-- AddForeignKey
ALTER TABLE "product_deployments" ADD CONSTRAINT "product_deployments_productId_fkey" FOREIGN KEY ("productId") REFERENCES "products"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "product_deployment_versions" ADD CONSTRAINT "product_deployment_versions_deploymentId_fkey" FOREIGN KEY ("deploymentId") REFERENCES "product_deployments"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "product_deployment_logs" ADD CONSTRAINT "product_deployment_logs_deploymentId_fkey" FOREIGN KEY ("deploymentId") REFERENCES "product_deployments"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "product_deployment_jobs" ADD CONSTRAINT "product_deployment_jobs_deploymentId_fkey" FOREIGN KEY ("deploymentId") REFERENCES "product_deployments"("id") ON DELETE CASCADE ON UPDATE CASCADE;

