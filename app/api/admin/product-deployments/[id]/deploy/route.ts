import { NextRequest, NextResponse } from 'next/server';
import prisma from '@/lib/db';
import { requireAdminSession } from '@/lib/product-deployment/auth';
import { enqueueDeploymentJob } from '@/lib/product-deployment/deployment';

export async function POST(
  _req: NextRequest,
  { params }: { params: Promise<{ id: string }> }
) {
  const auth = await requireAdminSession();
  if (!auth.ok) return auth.response;

  try {
    const { id } = await params;
    const deployment = await prisma.productDeployment.findUnique({ where: { id } });
    if (!deployment) {
      return NextResponse.json({ error: 'Deployment not found' }, { status: 404 });
    }

    const job = await enqueueDeploymentJob(deployment.id, deployment.currentVersion, 'DEPLOY');
    return NextResponse.json(
      {
        success: true,
        message: 'Deployment job queued for background worker.',
        job,
      },
      { status: 202 }
    );
  } catch (err) {
    console.error('[ProductDeployment Deploy POST] Error:', err);
    return NextResponse.json({ error: 'Failed to enqueue deployment job' }, { status: 500 });
  }
}
