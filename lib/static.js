import { createHash } from 'node:crypto';
import { gzipSync } from 'node:zlib';

// Only the server's explicit public-file allowlist reaches this responder.
export function staticResponder() {
  const compressed = new Map();
  return (req, res, file, content) => {
    const ext = file.split('.').pop();
    const text = { html:'text/html', js:'text/javascript', css:'text/css', svg:'image/svg+xml', txt:'text/plain' }[ext];
    const mime = text ? `${text}; charset=utf-8` : { webp:'image/webp', woff:'font/woff' }[ext];
    const digest = createHash('sha256').update(content).digest('hex');
    const etag = `W/"${digest}"`;
    res.setHeader('Cache-Control', 'public, max-age=0, must-revalidate');
    res.setHeader('ETag', etag);
    res.setHeader('Content-Type', mime);
    res.setHeader('Vary', 'Accept-Encoding');
    const matches = (req.headers['if-none-match'] || '').split(',').map(v => v.trim().replace(/^W\//, ''));
    if (matches.includes('*') || matches.includes(`"${digest}"`)) {
      res.writeHead(304); return res.end();
    }
    let output = content;
    const acceptsGzip = (req.headers['accept-encoding'] || '').split(',').some(value => {
      const [encoding, ...parameters] = value.trim().split(';');
      return encoding === 'gzip' && !parameters.some(p => /^\s*q=0(?:\.0*)?\s*$/.test(p));
    });
    if (text && content.length > 1024 && acceptsGzip) {
      let cached = compressed.get(file);
      if (cached?.digest !== digest) {
        cached = { digest, data:gzipSync(content) }; compressed.set(file, cached);
      }
      output = cached.data;
      res.setHeader('Content-Encoding', 'gzip');
    }
    res.setHeader('Content-Length', output.length);
    res.writeHead(200); res.end(req.method === 'HEAD' ? undefined : output);
  };
}
