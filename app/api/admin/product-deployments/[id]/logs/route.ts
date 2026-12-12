import { NextRequest, NextResponse } from 'next/server';
import prisma from '@/lib/db';
import { requireAdminSession } from '@/lib/product-deployment/auth';

export async function GET(
  req: NextRequest,
  { params }: { params: Promise<{ id: string }> }
) {
  const auth = await requireAdminSession();
  if (!auth.ok) return auth.response;

  try {
    const { id } = await params;
    const { searchParams } = new URL(req.url);
    const level = searchParams.get('level')?.toUpperCase();
    const limit = Math.min(Number(searchParams.get('limit') || 200), 500);

    const deployment = await prisma.productDeployment.findUnique({
      where: { id },
      select: { id: true, title: true, slug: true, subdomain: true, status: true },
    });
    if (!deployment) {
      return NextResponse.json({ error: 'Deployment not found' }, { status: 404 });
    }

    const where: Record<string, unknown> = { deploymentId: id };
    if (level && ['INFO', 'WARN', 'ERROR', 'SUCCESS'].includes(level)) {
      where.level = level;
    }

    const logs = await prisma.productDeploymentLog.findMany({
      where,
      orderBy: { createdAt: 'desc' },
      take: limit,
    });

    return NextResponse.json({ deployment, logs });
  } catch (err) {
    console.error('[ProductDeployment Logs GET] Error:', err);
    return NextResponse.json({ error: 'Failed to load logs' }, { status: 500 });
  }
}
