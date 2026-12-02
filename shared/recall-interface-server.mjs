import { readFile } from 'node:fs/promises';
import path from 'node:path';
import { recallStatisticsPath } from './local-config.mjs';

const assets = {
  '/recall-interface/design.mjs': ['recall-design.mjs', 'text/javascript'],
  '/recall-interface/standalone.mjs': ['recall-design-standalone.mjs', 'text/javascript'],
  '/recall-interface/design.css': ['recall-design.css', 'text/css'],
};
const motion = '/recall-interface/motion';

export async function serveRecallInterface(req, res, directory, statistics = process.env.RECALL_DESIGN_STATISTICS || recallStatisticsPath()) {
  const url = req.url?.split('?')[0];
  const asset = Object.hasOwn(assets, url) ? assets[url] : undefined;
  if (!asset && url !== motion) return false;
  const port = req.socket.localPort;
  if (!['127.0.0.1:' + port, 'localhost:' + port].includes(req.headers.host) ||
      (req.headers.origin && req.headers.origin !== 'http://' + req.headers.host)) {
    res.writeHead(403).end();
  } else if (!['GET', 'HEAD'].includes(req.method)) {
    res.writeHead(405).end();
  } else if (asset) {
    const body = await readFile(path.join(directory, asset[0])).catch(() => null);
    if (!body) res.writeHead(404).end();
    else res.writeHead(200, { 'Content-Type': asset[1] + '; charset=utf-8', 'Cache-Control': 'no-cache', 'X-Content-Type-Options': 'nosniff' })
      .end(req.method === 'HEAD' ? undefined : body);
  } else {
    let enabled = false;
    try { enabled = JSON.parse(await readFile(path.join(statistics, 'settings.json'), 'utf8')).interfaceMotion === true; } catch {}
    res.writeHead(200, { 'Content-Type': 'application/json; charset=utf-8', 'Cache-Control': 'no-store' })
      .end(req.method === 'HEAD' ? undefined : JSON.stringify({ enabled }));
  }
  return true;
}
