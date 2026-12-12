module.exports = {
  apps: [
    {
      name: 'nutritionalreviews-web',
      script: 'pnpm',
      args: 'start',
      cwd: __dirname,
      instances: 1,
      exec_mode: 'fork',
      autorestart: true,
      max_restarts: 10,
      min_uptime: '10s',
      env: {
        NODE_ENV: 'production',
        PORT: 3000,
      },
    },
    {
      name: 'nutritionalreviews-deploy-worker',
      script: 'pnpm',
      args: 'worker:product-deploy',
      cwd: __dirname,
      instances: 1,
      exec_mode: 'fork',
      autorestart: true,
      max_restarts: 20,
      min_uptime: '5s',
      kill_timeout: 15000,
      env: {
        NODE_ENV: 'production',
        PRODUCT_DEPLOYMENT_MODE: 'production',
        WORKER_POLL_INTERVAL_MS: '2500',
      },
    },
  ],
};
