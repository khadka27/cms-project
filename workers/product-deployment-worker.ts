import 'dotenv/config';
import os from 'os';
import prisma from '../lib/db';
import { executeDeploymentJob } from '../lib/product-deployment/deployment';
import { addDeploymentLog } from '../lib/product-deployment/logger';

const WORKER_ID = `${os.hostname()}-${process.pid}`;
const POLL_INTERVAL_MS = Number(process.env.WORKER_POLL_INTERVAL_MS || 2500);
const STALE_LOCK_MS = 5 * 60 * 1000; // 5 minutes

let shuttingDown = false;
let processingJob = false;

async function recoverStaleJobs(): Promise<void> {
  const cutoff = new Date(Date.now() - STALE_LOCK_MS);
  const staleJobs = await prisma.productDeploymentJob.findMany({
    where: {
      status: 'PROCESSING',
      OR: [{ lockedAt: { lt: cutoff } }, { lockedAt: null }],
    },
  });

  for (const job of staleJobs) {
    if (job.attempts < job.maxAttempts) {
      await prisma.productDeploymentJob.update({
        where: { id: job.id },
        data: {
          status: 'PENDING',
          lockedAt: null,
          lockedBy: null,
        },
      });
      await addDeploymentLog(job.deploymentId, {
        version: job.version,
        level: 'WARN',
        step: 'RECOVER',
        message: `Recovered interrupted job ${job.id} after worker restart (attempt ${job.attempts}/${job.maxAttempts})`,
      });
    } else {
      await prisma.productDeploymentJob.update({
        where: { id: job.id },
        data: {
          status: 'FAILED',
          error: 'Job exceeded maximum retry attempts after interruption.',
          completedAt: new Date(),
        },
      });
      await prisma.productDeployment.update({
        where: { id: job.deploymentId },
        data: {
          status: 'FAILED',
          lastError: 'Deployment worker restarted after exceeding maximum attempts.',
        },
      });
    }
  }
}

async function claimNextPendingJob() {
  const candidates = await prisma.productDeploymentJob.findMany({
    where: { status: 'PENDING' },
    orderBy: { createdAt: 'asc' },
    take: 5,
  });

  for (const candidate of candidates) {
    const claimed = await prisma.productDeploymentJob.updateMany({
      where: {
        id: candidate.id,
        status: 'PENDING',
      },
      data: {
        status: 'PROCESSING',
        lockedAt: new Date(),
        lockedBy: WORKER_ID,
        startedAt: candidate.startedAt || new Date(),
        attempts: { increment: 1 },
      },
    });

    if (claimed.count === 1) {
      return candidate;
    }
  }

  return null;
}

export async function processOnce(): Promise<boolean> {
  const job = await claimNextPendingJob();
  if (!job) return false;

  processingJob = true;
  console.log(`[Worker ${WORKER_ID}] Processing job ${job.id} (${job.jobType}) for deployment ${job.deploymentId} v${job.version}`);
  try {
    await executeDeploymentJob(job.id);
    console.log(`[Worker ${WORKER_ID}] Completed job ${job.id}`);
  } catch (err) {
    console.error(`[Worker ${WORKER_ID}] Job ${job.id} failed:`, err instanceof Error ? err.message : err);
  } finally {
    processingJob = false;
  }
  return true;
}

async function main() {
  const once = process.argv.includes('--once');
  console.log(`[Worker ${WORKER_ID}] Starting Product Deployment Worker (once=${once})`);

  await recoverStaleJobs();

  if (once) {
    while (await processOnce()) {
      // drain queue in single-pass mode
    }
    await prisma.$disconnect();
    return;
  }

  const handleShutdown = async (signal: string) => {
    console.log(`[Worker ${WORKER_ID}] Received ${signal}, shutting down gracefully...`);
    shuttingDown = true;
  };

  process.on('SIGINT', () => void handleShutdown('SIGINT'));
  process.on('SIGTERM', () => void handleShutdown('SIGTERM'));

  let ticks = 0;
  while (!shuttingDown) {
    try {
      const processed = await processOnce();
      ticks += 1;
      if (ticks % 24 === 0) {
        await recoverStaleJobs();
      }
      if (!processed) {
        await new Promise((r) => setTimeout(r, POLL_INTERVAL_MS));
      }
    } catch (err) {
      console.error(`[Worker ${WORKER_ID}] Poll loop error:`, err);
      await new Promise((r) => setTimeout(r, POLL_INTERVAL_MS));
    }
  }

  while (processingJob) {
    await new Promise((r) => setTimeout(r, 200));
  }

  await prisma.$disconnect();
  console.log(`[Worker ${WORKER_ID}] Exited cleanly.`);
}

main().catch(async (err) => {
  console.error('[ProductDeploymentWorker] Fatal error:', err);
  await prisma.$disconnect().catch(() => {});
  process.exit(1);
});
