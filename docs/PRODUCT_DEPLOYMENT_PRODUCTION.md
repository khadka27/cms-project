# Product HTML Deployment System — Contabo Production Setup

This guide explains how to enable automated subdomain deployment, isolated Nginx server blocks, Let's Encrypt SSL, and the background PM2 deployment worker on your Contabo VPS.

## 1. Wildcard DNS Configuration

Create an `A` (and optional `AAAA`) DNS record with your DNS provider pointing all product subdomains to your Contabo VPS IP:

```
Type: A
Host: *
Value: <YOUR_CONTABO_VPS_IP>
TTL: Auto / 300
```

Every deployed HTML product site will automatically resolve at `https://<productname>.nutritionalreviews.org`.

## 2. Install & Scope the Restricted Deployment Helper

The Next.js web application and PM2 worker never accept arbitrary shell commands. For Nginx config updates and `/var/www/fishtail-sites/product-deployments/` writes without running Node as full `root`, install the scoped helper:

```bash
sudo mkdir -p /var/www/fishtail-sites/product-deployments
sudo install -m 0750 -o root -g root scripts/nr-product-deploy-helper.sh /usr/local/bin/nr-product-deploy-helper
```

Grant your app user (e.g., `khadka27` or `www-data`) passwordless `sudo` strictly for `/usr/local/bin/nr-product-deploy-helper`:

```bash
echo "khadka27 ALL=(root) NOPASSWD: /usr/local/bin/nr-product-deploy-helper" | sudo tee /etc/sudoers.d/nr-product-deploy
sudo chmod 0440 /etc/sudoers.d/nr-product-deploy
sudo visudo -c
```

## 3. SSL Setup (Recommended: Wildcard Certificate)

Using a wildcard SSL certificate for `*.nutritionalreviews.org` avoids Let's Encrypt per-domain rate limits and deploys new product subdomains instantly over HTTPS:

```bash
sudo certbot certonly --manual --preferred-challenges dns \
  -d "*.nutritionalreviews.org" \
  -d "nutritionalreviews.org" \
  --email reviewsnutritional@gmail.com --agree-tos
```

Alternatively, if using `sslMode = INDIVIDUAL` in **Admin → Product Deployments → Settings**, the worker checks whether a valid certificate already exists and runs `certbot --nginx -d <subdomain> ...` automatically.

Ensure automatic Certbot renewal is active:

```bash
sudo systemctl status certbot.timer
```

## 4. Isolated Preview Origin (Recommended)

In `.env`:

```env
PRODUCT_DEPLOYMENT_MODE="production"
PRODUCT_BASE_DOMAIN="nutritionalreviews.org"
PRODUCT_DEPLOYMENT_ROOT="/var/www/fishtail-sites/product-deployments"
# Optional: dedicated preview origin if desired
# PRODUCT_PREVIEW_ORIGIN="https://preview.nutritionalreviews.org"
```

All pre-deployment previews in the admin UI run inside an opaque-origin sandboxed `<iframe>` (`sandbox="allow-scripts allow-forms"` without `allow-same-origin`) authenticated by short-lived HMAC-SHA256 path tokens so untrusted HTML/JS can never access the admin session or cookies.

## 5. Start Web App & Deployment Worker via PM2

```bash
pnpm build
pm2 start ecosystem.config.cjs
pm2 save
pm2 startup
```

On startup or restart, `nutritionalreviews-deploy-worker` automatically recovers any interrupted `PROCESSING` jobs and continues processing queued deployments.
