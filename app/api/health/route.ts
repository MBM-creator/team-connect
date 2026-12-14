import { NextResponse } from 'next/server';
export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';
export function GET() {
  return NextResponse.json({
    ok: true, service: 'team-connect', node: process.versions.node,
    sha: process.env.VERCEL_GIT_COMMIT_SHA?.slice(0, 7) ?? 'local',
  }, { headers: { 'Cache-Control': 'no-store' } });
}
