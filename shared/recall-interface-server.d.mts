import type { IncomingMessage, ServerResponse } from 'node:http';
export function serveRecallInterface(
  request: IncomingMessage,
  response: ServerResponse,
  assetsDirectory: string,
  statisticsDirectory?: string,
): Promise<boolean>;
