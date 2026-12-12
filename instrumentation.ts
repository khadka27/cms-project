export async function register() {
  if (process.env.NEXT_RUNTIME === 'nodejs') {
    const { recoverAndDrainPendingJobsOnStartup } = await import('@/lib/product-deployment/deployment');
    setTimeout(() => {
      void recoverAndDrainPendingJobsOnStartup();
    }, 3000);
  }
}
