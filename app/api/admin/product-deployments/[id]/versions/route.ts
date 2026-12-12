import { NextRequest, NextResponse } from 'next/server';
import prisma from '@/lib/db';
import { requireAdminSession } from '@/lib/product-deployment/auth';
import { signPreviewToken } from '@/lib/product-deployment/validation';
import { getDeploymentRuntimeConfig } from '@/lib/product-deployment/config';

export async function GET(
  _req: NextRequest,
  { params }: { params: Promise<{ id: string }> }
) {
  const auth = await requireAdminSession();
  if (!auth.ok) return auth.response;

  try {
    const { id } = await params;
    const deployment = await prisma.productDeployment.findUnique({
      where: { id },
      select: {
        id: true,
        title: true,
        slug: true,
        subdomain: true,
        currentVersion: true,
        status: true,
      },
    });
    if (!deployment) {
      return NextResponse.json({ error: 'Deployment not found' }, { status: 404 });
    }

    const [versions, jobs, cfg] = await Promise.all([
      prisma.productDeploymentVersion.findMany({
        where: { deploymentId: id },
        orderBy: { version: 'desc' },
      }),
      prisma.productDeploymentJob.findMany({
        where: { deploymentId: id },
        orderBy: { createdAt: 'desc' },
        take: 25,
      }),
      getDeploymentRuntimeConfig(),
    ]);

    const previewOrigin = cfg.previewOrigin ? cfg.previewOrigin.replace(/\/$/, '') : '';
    const enrichedVersions = versions.map((v) => {
      const { token, exp } = signPreviewToken(id, v.version, 1800);
      return {
        ...v,
        previewUrl: `${previewOrigin}/api/preview/product-deployments/${id}/${v.version}/${token}/${exp}/${v.mainHtmlFile}`,
      };
    });

    return NextResponse.json({
      deployment,
      versions: enrichedVersions,
      jobs,
    });
  } catch (err) {
    console.error('[ProductDeployment Versions GET] Error:', err);
    return NextResponse.json({ error: 'Failed to load version history' }, { status: 500 });
  }
}
