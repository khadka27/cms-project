-- AlterTable
ALTER TABLE "product_deployment_settings"
  ALTER COLUMN "deploymentMode" SET DEFAULT 'CUSTOM_NGINX_PROXY';
UPDATE "product_deployment_settings"
  SET "deploymentMode" = 'CUSTOM_NGINX_PROXY'
  WHERE "deploymentMode" = 'COOLIFY_PROXY';
