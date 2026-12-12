#!/usr/bin/env bash
# Restricted deployment helper for NutritionalReviews Product HTML Deployment Worker
# Install to: /usr/local/bin/nr-product-deploy-helper (chown root:root, chmod 750)
# Grant narrow sudoers permission to PM2 app user ONLY for this script:
#   khadka27 ALL=(root) NOPASSWD: /usr/local/bin/nr-product-deploy-helper

set -euo pipefail

DEPLOYMENT_ROOT="${PRODUCT_DEPLOYMENT_ROOT:-/var/www/fishtail-sites/product-deployments}"
NGINX_AVAILABLE="${NGINX_SITES_AVAILABLE:-/etc/nginx/sites-available}"
NGINX_ENABLED="${NGINX_SITES_ENABLED:-/etc/nginx/sites-enabled}"

validate_slug() {
  local slug="$1"
  if [[ ! "$slug" =~ ^[a-z0-9]([a-z0-9-]{0,61}[a-z0-9])?$ ]]; then
    echo "ERROR: Invalid slug '$slug'" >&2
    exit 1
  fi
}

validate_domain() {
  local host="$1"
  if [[ ! "$host" =~ ^[a-z0-9]([a-z0-9-]{0,61}[a-z0-9])?(\.[a-z0-9-]+)+$ ]]; then
    echo "ERROR: Invalid domain '$host'" >&2
    exit 1
  fi
}

CMD="${1:-}"
case "$CMD" in
  sync-files)
    SLUG="${2:-}"
    SRC_DIR="${3:-}"
    validate_slug "$SLUG"
    if [[ -z "$SRC_DIR" || ! -d "$SRC_DIR" ]]; then
      echo "ERROR: Source directory not found" >&2
      exit 1
    fi
    # Enforce source path stays within app storage directory
    REAL_SRC="$(realpath "$SRC_DIR")"
    if [[ "$REAL_SRC" != *"/storage/product-deployments/"* ]]; then
      echo "ERROR: Source directory outside approved storage root" >&2
      exit 1
    fi

    mkdir -p "$DEPLOYMENT_ROOT"
    LIVE_DIR="$DEPLOYMENT_ROOT/$SLUG"
    STAGING_DIR="$DEPLOYMENT_ROOT/${SLUG}.staging.$$"
    BACKUP_DIR="$DEPLOYMENT_ROOT/${SLUG}.backup"

    rm -rf "$STAGING_DIR"
    mkdir -p "$STAGING_DIR"
    cp -a "$REAL_SRC/." "$STAGING_DIR/"
    find "$STAGING_DIR" -type d -exec chmod 755 {} +
    find "$STAGING_DIR" -type f -exec chmod 644 {} +

    if [[ -d "$LIVE_DIR" ]]; then
      rm -rf "$BACKUP_DIR"
      mv "$LIVE_DIR" "$BACKUP_DIR"
    fi
    mv "$STAGING_DIR" "$LIVE_DIR"
    ;;

  install-nginx)
    SLUG="${2:-}"
    SRC_CONF="${3:-}"
    validate_slug "$SLUG"
    if [[ -z "$SRC_CONF" || ! -f "$SRC_CONF" ]]; then
      echo "ERROR: Nginx config file not found" >&2
      exit 1
    fi
    REAL_CONF="$(realpath "$SRC_CONF")"
    if [[ "$REAL_CONF" != *"/storage/product-deployments/"* ]]; then
      echo "ERROR: Config file outside approved storage root" >&2
      exit 1
    fi
    CONF_NAME="nr-product-${SLUG}.conf"
    install -m 0644 -o root -g root "$REAL_CONF" "$NGINX_AVAILABLE/$CONF_NAME"
    ln -sfn "$NGINX_AVAILABLE/$CONF_NAME" "$NGINX_ENABLED/$CONF_NAME"
    ;;

  remove-nginx)
    SLUG="${2:-}"
    validate_slug "$SLUG"
    CONF_NAME="nr-product-${SLUG}.conf"
    rm -f "$NGINX_ENABLED/$CONF_NAME" "$NGINX_AVAILABLE/$CONF_NAME"
    ;;

  test-nginx)
    nginx -t
    ;;

  reload-nginx)
    systemctl reload nginx
    ;;

  issue-ssl)
    SUBDOMAIN="${2:-}"
    EMAIL="${3:-}"
    validate_domain "$SUBDOMAIN"
    if [[ ! "$EMAIL" =~ ^[A-Za-z0-9._%+-]+@[A-Za-z0-9.-]+\.[A-Za-z]{2,}$ ]]; then
      echo "ERROR: Invalid Certbot email" >&2
      exit 1
    fi
    certbot --nginx -d "$SUBDOMAIN" --non-interactive --agree-tos --email "$EMAIL" --redirect
    ;;

  *)
    echo "ERROR: Unsupported command '$CMD'" >&2
    exit 1
    ;;
esac
