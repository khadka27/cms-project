# Product HTML Deployment System — Coolify & Nginx Production Setup

This guide explains how to run the HTML Product Upload & Subdomain Deployment System on **Coolify** (recommended) or dedicated host **Nginx**.

## Option A: Coolify Production Setup (Recommended)

Because Coolify runs the Next.js app inside a Docker container behind Coolify's reverse proxy (Traefik / Caddy):

### 1. Wildcard DNS Record
Add a wildcard DNS `A` record pointing to your server IP:
```
Type: A
Host: *
Value: <YOUR_SERVER_IP>
```

### 2. Coolify Domains (`Manage Domains`)
In your Coolify Application → **General → Domains**:
```
https://nutritionalreviews.org,https://*.nutritionalreviews.org
```
Coolify automatically provisions Let's Encrypt HTTPS certificates and proxies subdomain requests (`<productname>.nutritionalreviews.org`) straight into port `3011` (`proxy.ts` → `/api/live-product/[host]`).

### 3. Coolify Persistent Storage (CRITICAL!)
In Coolify Application → **Storages → + Add Persistent Storage**:
- Mount Path: `/app/storage` (or `/var/www/product-deployments` if preferred, matching `Deployment Root Directory` in Settings)

This preserves uploaded `.zip` packages, previews, and live deployed product sites across container rebuilds.

### 4. Environment Variables
```env
PRODUCT_DEPLOYMENT_TARGET="COOLIFY_PROXY"
PRODUCT_BASE_DOMAIN="nutritionalreviews.org"
PRODUCT_DEPLOYMENT_ROOT="/var/www/product-deployments"
```
In `COOLIFY_PROXY` mode:
- Uploaded product sites deploy automatically in the background as soon as you click **Deploy** (no separate PM2 worker required).
- If `/var/www/product-deployments` is not mounted/writable inside the container, files automatically store safely inside `/app/storage/product-deployments/live/<slug>`.
- Isolated Nginx `.conf` files are still generated in `/app/storage/product-deployments/nginx/` in case you also front Coolify with an external Nginx proxy.

---

## Option B: Dedicated Host Nginx + Certbot + PM2

If you run directly on the host OS or mount `/var/www/product-deployments` + host Nginx into the container:

1. Switch **Deployment Engine Mode** in **Admin → Productos HTML → Settings** to **Dedicated Host Nginx + Certbot CLI**.
2. Install the scoped helper script:
   ```bash
   sudo mkdir -p /var/www/product-deployments
   sudo install -m 0750 -o root -g root scripts/nr-product-deploy-helper.sh /usr/local/bin/nr-product-deploy-helper
   ```
3. Grant narrow `sudoers` permission for `/usr/local/bin/nr-product-deploy-helper`.
4. Run both web + worker via PM2 (`pm2 start ecosystem.config.cjs`).
