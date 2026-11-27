import { handleRequest } from '@/lib/server/service';
export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';
export const maxDuration = 300;
const handler = (request: Request) => handleRequest(request);
export const GET = handler;
export const POST = handler;
export const PATCH = handler;
export const DELETE = handler;
