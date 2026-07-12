#!/usr/bin/env node
'use strict';

const fs = require('fs');
const http = require('http');
const path = require('path');

const projectRoot = path.resolve(__dirname, '../..');
const logPath = path.join(__dirname, 'magazine-reading-log.jsonl');
const port = Number(process.env.PORT || 4177);

const mimeTypes = {
  '.css': 'text/css; charset=utf-8',
  '.html': 'text/html; charset=utf-8',
  '.js': 'text/javascript; charset=utf-8',
  '.json': 'application/json; charset=utf-8',
  '.jsonl': 'application/x-ndjson; charset=utf-8',
  '.mp3': 'audio/mpeg',
  '.pdf': 'application/pdf',
  '.svg': 'image/svg+xml',
  '.wav': 'audio/wav',
};

function send(res, status, body, type = 'text/plain; charset=utf-8') {
  res.writeHead(status, {
    'Content-Type': type,
    'Cache-Control': 'no-store',
  });
  res.end(body);
}

function safePath(urlPath) {
  const decoded = decodeURIComponent(urlPath.split('?')[0]);
  const normalized = path.normalize(decoded).replace(/^(\.\.[/\\])+/, '');
  const filePath = path.join(projectRoot, normalized === '/' ? 'index.html' : normalized);
  return filePath.startsWith(projectRoot) ? filePath : null;
}

function appendLog(req, res) {
  let body = '';
  req.setEncoding('utf8');
  req.on('data', (chunk) => {
    body += chunk;
    if (body.length > 1024 * 1024) req.destroy();
  });
  req.on('end', () => {
    let lines = '';
    try {
      lines = body
        .split('\n')
        .map((line) => line.trim())
        .filter(Boolean)
        .map((line) => {
          JSON.parse(line);
          return `${line}\n`;
        })
        .join('');
    } catch (err) {
      send(res, 400, `Ungueltiges JSONL: ${err.message}`);
      return;
    }
    if (!lines) {
      send(res, 204, '');
      return;
    }
    fs.appendFile(logPath, lines, (err) => {
      if (err) {
        send(res, 500, `Log konnte nicht geschrieben werden: ${err.message}`);
        return;
      }
      send(res, 204, '');
    });
  });
  req.on('error', () => send(res, 400, 'Ungueltige Anfrage'));
}

const server = http.createServer((req, res) => {
  if (req.method === 'POST' && req.url.split('?')[0] === '/apps/magazin-reader/magazine-reading-log.jsonl') {
    try {
      appendLog(req, res);
    } catch (err) {
      send(res, 400, `Ungueltiges JSONL: ${err.message}`);
    }
    return;
  }

  if (req.method !== 'GET' && req.method !== 'HEAD') {
    send(res, 405, 'Method not allowed');
    return;
  }

  const filePath = safePath(req.url);
  if (!filePath) {
    send(res, 403, 'Forbidden');
    return;
  }

  fs.readFile(filePath, (err, data) => {
    if (err) {
      send(res, err.code === 'ENOENT' ? 404 : 500, err.code === 'ENOENT' ? 'Not found' : err.message);
      return;
    }
    const type = mimeTypes[path.extname(filePath).toLowerCase()] || 'application/octet-stream';
    res.writeHead(200, { 'Content-Type': type });
    if (req.method === 'HEAD') res.end();
    else res.end(data);
  });
});

server.listen(port, () => {
  console.log(`HUMEX magazine log collector: http://127.0.0.1:${port}/`);
  console.log(`Writing magazine events to ${logPath}`);
});
