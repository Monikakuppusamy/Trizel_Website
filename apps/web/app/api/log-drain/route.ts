// app/api/log-drain/route.ts
import { NextRequest, NextResponse } from 'next/server';

import crypto from 'crypto';

const GRAFANA_OTLP_URL = process.env.GRAFANA_OTLP_URL;
const GRAFANA_AUTH = process.env.GRAFANA_AUTH;
const VERCEL_DRAIN_SECRET = process.env.VERCEL_DRAIN_SECRET;

// Constant-time comparison to prevent timing attacks
function secureCompare(a: string, b: string): boolean {
  if (a.length !== b.length) return false;
  return crypto.timingSafeEqual(Buffer.from(a), Buffer.from(b));
}

// Verify x-vercel-signature header
function verifySignature(body: string, signature: string | null): boolean {
  if (!signature || !VERCEL_DRAIN_SECRET) return false;

  const hmac = crypto.createHmac('sha1', VERCEL_DRAIN_SECRET);
  const digest = hmac.update(body).digest('hex');

  return secureCompare(digest, signature);
}

export async function POST(req: NextRequest) {
  const body = await req.text();
  const signature = req.headers.get('x-vercel-signature');

  // Verify request is from Vercel (skip if VERCEL_DRAIN_SECRET is not set)
  // NOTE: No console.log/error here to prevent feedback loop
  if (VERCEL_DRAIN_SECRET && !verifySignature(body, signature)) {
    return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });
  }

  // Validate Grafana configuration
  if (!GRAFANA_OTLP_URL || !GRAFANA_AUTH) {
    return NextResponse.json({ error: 'Server misconfigured' }, { status: 500 });
  }

  try {
    const logLines = body.split('\n').filter(Boolean);

    const logRecords = logLines
      .map((line) => {
        try {
          return JSON.parse(line);
        } catch {
          return null;
        }
      })
      .filter((log): log is NonNullable<typeof log> => {
        if (!log) return false;

        // Filter out log-drain's own logs to prevent recursion
        const path = log.path || log.requestPath || '';
        if (path.includes('/api/log-drain')) return false;
        if (path.includes('log-drain')) return false;

        // Filter by proxy path (Vercel sometimes uses this field)
        const proxyPath = log.proxy?.path || '';
        if (proxyPath.includes('log-drain')) return false;

        // Filter out any log message mentioning log-drain (catch-all)
        const message = log.message || log.text || '';
        if (typeof message === 'string' && message.toLowerCase().includes('log-drain')) {
          return false;
        }

        // Filter out Vercel's function execution metadata (START/END/REPORT)
        if (typeof message === 'string') {
          if (message.startsWith('START RequestId:')) return false;
          if (message.startsWith('END RequestId:')) return false;
          if (message.startsWith('REPORT RequestId:')) return false;
        }

        // Filter out edge/lambda logs that lack useful context
        // These are often internal function logs from the drain itself
        const source = log.source || '';
        if (source === 'lambda' && path === '') {
          if (log.type === 'stdout' || log.type === 'stderr') {
            // Skip internal function logs without HTTP context
            if (!log.statusCode && !log.method) return false;
          }
        }

        return true;
      })
      .map((log) => {
        const timestamp = log.timestamp || Date.now();
        const message = log.message || log.text || JSON.stringify(log);

        return {
          timeUnixNano: String(timestamp * 1000000),
          body: { stringValue: message },
          severityText: mapLevel(log.level),
          attributes: buildAttributes(log),
        };
      });

    // Skip if no logs after filtering
    if (logRecords.length === 0) {
      return NextResponse.json({ ok: true, count: 0, skipped: true });
    }

    const otlpPayload = {
      resourceLogs: [
        {
          resource: {
            attributes: [
              { key: 'service.name', value: { stringValue: 'trizel-app' } },
              {
                key: 'deployment.environment',
                value: { stringValue: process.env.VERCEL_ENV || 'production' },
              },
            ],
          },
          scopeLogs: [
            {
              scope: { name: 'vercel-log-drain' },
              logRecords,
            },
          ],
        },
      ],
    };

    const response = await fetch(GRAFANA_OTLP_URL, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Authorization: GRAFANA_AUTH,
      },
      body: JSON.stringify(otlpPayload),
    });

    if (!response.ok) {
      // Don't log errors - return status only to prevent feedback loop
      return NextResponse.json({ error: 'Forward failed' }, { status: 502 });
    }

    return NextResponse.json({ ok: true, count: logRecords.length });
  } catch {
    // Don't log errors - return status only to prevent feedback loop
    return NextResponse.json({ error: 'Processing failed' }, { status: 500 });
  }
}

// Vercel sends GET to verify endpoint during setup
export async function GET(req: NextRequest) {
  const verifyHeader = req.headers.get('x-vercel-verify');

  if (verifyHeader) {
    return new NextResponse(verifyHeader, {
      status: 200,
      headers: { 'x-vercel-verify': verifyHeader },
    });
  }

  return NextResponse.json({ status: 'Log drain endpoint active' });
}

function mapLevel(level?: string): string {
  const map: Record<string, string> = {
    error: 'ERROR',
    warn: 'WARN',
    warning: 'WARN',
    info: 'INFO',
    debug: 'DEBUG',
    log: 'INFO',
  };
  return map[level?.toLowerCase() || ''] || 'INFO';
}

function buildAttributes(log: any) {
  const attrs: any[] = [];

  // Add all useful fields from Vercel's log format
  if (log.type)
    attrs.push({ key: 'log.type', value: { stringValue: log.type } });
  if (log.source)
    attrs.push({ key: 'source', value: { stringValue: log.source } });
  if (log.projectName)
    attrs.push({ key: 'project', value: { stringValue: log.projectName } });
  if (log.deploymentId)
    attrs.push({
      key: 'deployment.id',
      value: { stringValue: log.deploymentId },
    });
  if (log.host) attrs.push({ key: 'host', value: { stringValue: log.host } });
  if (log.path)
    attrs.push({ key: 'http.path', value: { stringValue: log.path } });
  if (log.requestPath)
    attrs.push({ key: 'http.path', value: { stringValue: log.requestPath } });
  if (log.statusCode)
    attrs.push({
      key: 'http.status_code',
      value: { intValue: log.statusCode },
    });
  if (log.requestId)
    attrs.push({ key: 'request.id', value: { stringValue: log.requestId } });
  if (log.environment)
    attrs.push({ key: 'environment', value: { stringValue: log.environment } });

  return attrs;
}
