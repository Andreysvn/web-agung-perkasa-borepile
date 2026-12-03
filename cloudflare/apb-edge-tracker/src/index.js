/**
 * Cloudflare Worker: Agung Perkasa Borepile Edge Tracker (/api/track)
 * Reads real Full IP (CF-Connecting-IP) and real geolocation (cf.city / cf.region / cf.country)
 * on Cloudflare edge without any third-party API or cookies, then forwards to Apps Script Webhook.
 */

const ALLOWED_ORIGINS = new Set([
  'https://agungperkasaborepile.com',
  'https://www.agungperkasaborepile.com',
]);

function corsHeaders(request) {
  const origin = request.headers.get('Origin') || '';
  const allowOrigin = ALLOWED_ORIGINS.has(origin) ? origin : 'https://agungperkasaborepile.com';
  return {
    'Access-Control-Allow-Origin': allowOrigin,
    'Access-Control-Allow-Methods': 'GET, POST, OPTIONS',
    'Access-Control-Allow-Headers': 'Content-Type',
    'Vary': 'Origin',
    'Cache-Control': 'no-store',
  };
}

function formatEdgeLocation(cf) {
  if (!cf || typeof cf !== 'object') return '';
  const clean = (v) => String(v || '').replace(/·/g, ' ').replace(/[\r\n]+/g, ' ').trim();
  const city = clean(cf.city);
  const region = clean(cf.region);
  const country = clean(cf.country);

  const localParts = [];
  if (city) localParts.push(city);
  if (region && region.toLowerCase() !== city.toLowerCase()) localParts.push(region);

  if (localParts.length > 0) {
    const area = localParts.join(', ');
    return country ? `${area} (${country})` : area;
  }
  if (country === 'ID') return 'Indonesia (CF)';
  return country ? `${country} (CF)` : '';
}

function resolveIp(rawIp, ipMode) {
  const ip = String(rawIp || '').trim();
  if (!ip) return '-';
  if (ipMode === 'masked24' && /^\d{1,3}(\.\d{1,3}){3}$/.test(ip)) {
    const parts = ip.split('.');
    return `${parts[0]}.${parts[1]}.${parts[2]}.0/24`;
  }
  return ip.slice(0, 64);
}

function enrichDevice(device, locLabel) {
  const cleanDevice = String(device || '-')
    .replace(/\s*·\s*Loc:[^·]+$/i, '')
    .trim() || '-';
  if (!locLabel) return cleanDevice.slice(0, 256);
  const suffix = ` · Loc:${locLabel}`;
  const maxBase = Math.max(0, 256 - suffix.length);
  return `${cleanDevice.slice(0, maxBase)}${suffix}`;
}

export default {
  async fetch(request, env, ctx) {
    const headers = corsHeaders(request);

    if (request.method === 'OPTIONS') {
      return new Response(null, { status: 204, headers });
    }

    const rawIp = request.headers.get('cf-connecting-ip') || '';
    const ip = resolveIp(rawIp, env.IP_MODE || 'full');
    const cf = request.cf || {};
    const locLabel = formatEdgeLocation(cf);

    if (request.method === 'GET') {
      return new Response(JSON.stringify({
        ok: true,
        service: 'Agung Perkasa Edge Tracker',
        status: 'READY',
        ipMode: env.IP_MODE || 'full',
        ip,
        city: cf.city || '',
        region: cf.region || '',
        country: cf.country || '',
        colo: cf.colo || '',
        loc: locLabel,
      }), {
        status: 200,
        headers: { ...headers, 'Content-Type': 'application/json; charset=UTF-8' },
      });
    }

    if (request.method !== 'POST') {
      return new Response(JSON.stringify({ ok: false, error: 'Method not allowed' }), {
        status: 405,
        headers: { ...headers, 'Content-Type': 'application/json; charset=UTF-8' },
      });
    }

    const webhookUrl = String(env.WEBHOOK_URL || '').trim();
    if (!webhookUrl) {
      return new Response(JSON.stringify({ ok: false, error: 'WEBHOOK_URL not configured' }), {
        status: 500,
        headers: { ...headers, 'Content-Type': 'application/json; charset=UTF-8' },
      });
    }

    try {
      const rawBody = await request.text();
      if (!rawBody || rawBody.length > 16384) {
        return new Response(JSON.stringify({ ok: false, error: 'Invalid payload size' }), {
          status: 400,
          headers: { ...headers, 'Content-Type': 'application/json; charset=UTF-8' },
        });
      }

      const parsed = JSON.parse(rawBody);
      const isBatchArray = Array.isArray(parsed);
      const isBatchObj = !isBatchArray && parsed && Array.isArray(parsed.events);
      const items = isBatchArray ? parsed : (isBatchObj ? parsed.events : [parsed]);

      const enrichedItems = items.slice(0, 20).map((item) => {
        if (!item || typeof item !== 'object' || Array.isArray(item)) return item;
        return {
          ...item,
          ip,
          device: enrichDevice(item.device, locLabel),
        };
      });

      const forwardBody = JSON.stringify(
        isBatchArray ? enrichedItems : (isBatchObj ? { ...parsed, events: enrichedItems } : enrichedItems[0])
      );

      ctx.waitUntil(
        fetch(webhookUrl, {
          method: 'POST',
          headers: { 'Content-Type': 'text/plain;charset=UTF-8' },
          body: forwardBody,
          redirect: 'follow',
        }).catch(() => {})
      );

      return new Response(JSON.stringify({ ok: true, queued: enrichedItems.length }), {
        status: 202,
        headers: { ...headers, 'Content-Type': 'application/json; charset=UTF-8' },
      });
    } catch (_) {
      return new Response(JSON.stringify({ ok: false, error: 'Invalid JSON payload' }), {
        status: 400,
        headers: { ...headers, 'Content-Type': 'application/json; charset=UTF-8' },
      });
    }
  },
};
