-- AlterTable
ALTER TABLE "product_deployment_settings"
  ADD COLUMN IF NOT EXISTS "deploymentMode" TEXT NOT NULL DEFAULT 'COOLIFY_PROXY',
  ALTER COLUMN "deploymentRoot" SET DEFAULT '/var/www/product-deployments';
