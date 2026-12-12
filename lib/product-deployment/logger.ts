import prisma from '@/lib/db';
import type { DeploymentLogLevel } from '@prisma/client';

export interface LogEntryInput {
  version?: number;
  level?: DeploymentLogLevel;
  step?: string;
  message: string;
  details?: unknown;
}

export async function addDeploymentLog(deploymentId: string, entry: LogEntryInput): Promise<void> {
  try {
    let detailsStr: string | null = null;
    if (entry.details !== undefined && entry.details !== null) {
      detailsStr =
        typeof entry.details === 'string'
          ? entry.details
          : JSON.stringify(entry.details, null, 2);
      if (detailsStr.length > 10000) {
        detailsStr = detailsStr.slice(0, 10000) + '\n... [truncated]';
      }
    }

    await prisma.productDeploymentLog.create({
      data: {
        deploymentId,
        version: entry.version ?? null,
        level: entry.level ?? 'INFO',
        step: entry.step ?? null,
        message: entry.message.slice(0, 500),
        details: detailsStr,
      },
    });
  } catch (err) {
    console.error('[ProductDeploymentLogger] Failed to write log:', err);
  }
}
