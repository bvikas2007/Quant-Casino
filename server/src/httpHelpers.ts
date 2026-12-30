import type { FastifyReply, FastifyRequest } from 'fastify';
import { StoreError } from './types.js';

export function handleRouteError(
  error: unknown,
  request: FastifyRequest,
  reply: FastifyReply
) {
  if (error instanceof StoreError) {
    return reply.status(error.statusCode).send({
      code: error.code,
      message: error.message,
    });
  }
  request.log.error(error, 'Unhandled route error');
  return reply.status(500).send({
    code: 'INTERNAL_ERROR',
    message: 'Something went wrong on the server. Please try again.',
  });
}

export async function postInternalBridge(
  baseUrl: string,
  secret: string,
  path: string,
  payload: unknown
): Promise<void> {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), 3_000);

  try {
    await fetch(`${baseUrl.replace(/\/$/, '')}${path}`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        'x-internal-secret': secret,
      },
      body: JSON.stringify(payload),
      signal: controller.signal,
    });
  } catch {
    // Non-fatal if peer server is offline during isolated dev/restart
  } finally {
    clearTimeout(timer);
  }
}
