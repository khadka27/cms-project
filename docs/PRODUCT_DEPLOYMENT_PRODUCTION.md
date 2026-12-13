# Product HTML Deployment System — Coolify + Custom Host Nginx Setup

This guide explains how to run the HTML Product Upload & Subdomain Deployment System when your Next.js app runs in **Coolify** (port `3011`) behind your **custom host Nginx reverse proxy** and **Cloudflare DNS**.

## Architecture (Coolify App + Custom Host Nginx)

### 1. Cloudflare DNS Record
Add a wildcard `A` record in Cloudflare pointing to your Contabo VPS IP:
```
Type: A
Name: *
Content: <YOUR_CONTABO_SERVER_IP>
Proxy: Proxied
```
*(Or use `CLOUDFLARE_API_TOKEN` + `CLOUDFLARE_ZONE_ID` + `CLOUDFLARE_DOMAIN` + `DEPLOYMENT_SERVER_IP` in `.env` for automatic per-subdomain Cloudflare API DNS management.)*

### 2. Custom Host Nginx Wildcard Config (Proxying to Coolify Port 3011)
In your host `/etc/nginx/sites-available/nutritionalreviews.conf`:

```nginx
server {
    listen 80;
    listen [::]:80;
    server_name nutritionalreviews.org *.nutritionalreviews.org;
    return 301 https://$host$request_uri;
}

server {
    listen 443 ssl http2;
    listen [::]:443 ssl http2;
    server_name nutritionalreviews.org *.nutritionalreviews.org;

    # Cloudflare Origin Certificate or Wildcard Let's Encrypt
    ssl_certificate     /etc/ssl/cloudflare/nutritionalreviews.org.pem;
    ssl_certificate_key /etc/ssl/cloudflare/nutritionalreviews.org.key;

    client_max_body_size 60M;

    location / {
        proxy_pass http://127.0.0.1:3011;
        proxy_http_version 1.1;
        proxy_set_header Host $host;
        proxy_set_header X-Forwarded-Host $host;
        proxy_set_header X-Real-IP $remote_addr;
        proxy_set_header X-Forwarded-For $proxy_add_x_forwarded_for;
        proxy_set_header X-Forwarded-Proto $scheme;
        proxy_set_header Upgrade $http_upgrade;
        proxy_set_header Connection "upgrade";
    }
}
```
Enable & reload:
```bash
sudo nginx -t && sudo systemctl reload nginx
```
Now every deployed subdomain (`https://<productname>.nutritionalreviews.org`) passes cleanly through your custom host Nginx → Coolify port `3011` → `proxy.ts` → `/api/live-product/[host]`, serving static HTML/CSS/JS/images directly without SSH or per-product Nginx edits!

### 3. Coolify Persistent Storage (CRITICAL!)
In Coolify Application → **Storages → + Add Persistent Storage**:
- Mount Path (Destination Path inside container): `/app/storage`

In `CUSTOM_NGINX_PROXY` mode (`PRODUCT_DEPLOYMENT_TARGET=CUSTOM_NGINX_PROXY`), uploaded `.zip` archives, extracted previews, **and** live deployed HTML product folders (`live/`) are all stored inside `/app/storage/product-deployments` (not in ephemeral `/var/www/product-deployments`) so every deployed site persists across Coolify rebuilds and automatically restores if any legacy path changed.

### 4. Server Environment Variables (Coolify Secrets — Never use `NEXT_PUBLIC_`)
```env
PRODUCT_DEPLOYMENT_TARGET="CUSTOM_NGINX_PROXY"
PRODUCT_BASE_DOMAIN="nutritionalreviews.org"
PRODUCT_STORAGE_ROOT="/app/storage/product-deployments"
PRODUCT_DEPLOYMENT_ROOT="/var/www/product-deployments"

CLOUDFLARE_API_TOKEN="your_cloudflare_api_token"
CLOUDFLARE_ZONE_ID="your_cloudflare_zone_id"
CLOUDFLARE_DOMAIN="nutritionalreviews.org"
DEPLOYMENT_SERVER_IP="YOUR_CONTABO_SERVER_IP"
```

---

## Alternative Option: Direct Static Files via Host Nginx (`NGINX_HOST`)

If you prefer host Nginx serving static files directly from `/var/www/product-deployments` without proxying subdomains to Next.js:
1. Mount `/var/www/product-deployments` and configure `/usr/local/bin/nr-product-deploy-helper` (`scripts/nr-product-deploy-helper.sh`).
2. Switch **Deployment Engine Mode** in **Admin → Productos HTML → Settings** to **Direct Host Nginx Static Files + Certbot CLI**.
