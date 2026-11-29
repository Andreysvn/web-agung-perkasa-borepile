// Attribution & telemetry payload builder (90-day window, bot-safe beacon queue)

export const ATTRIBUTION_TTL_MS = 90 * 24 * 60 * 60 * 1000;
export const DEFAULT_ATTRIBUTION_KEY = 'apb_attribution';
export const DEFAULT_WA_CLICK_KEY = 'apb_last_wa_click';

const TRACKED_EVENTS = new Set([
  'LANDING',
  'CLICK_WA',
  'CLICK_PHONE',
  'SCROLL_25',
  'SCROLL_50',
  'SCROLL_75',
  'SCROLL_90',
  'SCROLL_100',
  'SCROLL',
]);

export const EMPTY_ATTRIBUTION = {
  gclid: '',
  utmSource: '',
  utmMedium: '',
  utmCampaign: '',
  utmTerm: '',
  utmContent: '',
  capturedAt: 0,
};

/**
 * Capture GCLID & UTM query parameters or retain still-valid stored attribution.
 */
export function captureAttribution(search, now = Date.now(), previous = null) {
  const params = new URLSearchParams(search || '');
  const gclid = params.get('gclid');
  const utmSource = params.get('utm_source');
  const utmMedium = params.get('utm_medium');
  const utmCampaign = params.get('utm_campaign');
  const utmTerm = params.get('utm_term');
  const utmContent = params.get('utm_content');

  if ([gclid, utmSource, utmMedium, utmCampaign, utmTerm, utmContent].some(Boolean)) {
    return {
      gclid: gclid || '',
      utmSource: utmSource || '',
      utmMedium: utmMedium || '',
      utmCampaign: utmCampaign || '',
      utmTerm: utmTerm || '',
      utmContent: utmContent || '',
      capturedAt: now,
    };
  }

  if (previous && Number.isFinite(previous.capturedAt)) {
    const age = now - previous.capturedAt;
    if (age >= 0 && age <= ATTRIBUTION_TTL_MS) {
      return {
        gclid: typeof previous.gclid === 'string' ? previous.gclid : '',
        utmSource: typeof previous.utmSource === 'string' ? previous.utmSource : '',
        utmMedium: typeof previous.utmMedium === 'string' ? previous.utmMedium : '',
        utmCampaign: typeof previous.utmCampaign === 'string' ? previous.utmCampaign : '',
        utmTerm: typeof previous.utmTerm === 'string' ? previous.utmTerm : '',
        utmContent: typeof previous.utmContent === 'string' ? previous.utmContent : '',
        capturedAt: previous.capturedAt,
      };
    }
  }

  return { ...EMPTY_ATTRIBUTION };
}

/**
 * Format compact human- and parser-friendly reference tag for WhatsApp messages.
 */
export function formatAttributionRef(attribution) {
  const source = attribution || EMPTY_ATTRIBUTION;
  const parts = [];

  if (source.gclid) {
    parts.push(`GCLID:${source.gclid}`);
  }

  const utmChain = [source.utmSource, source.utmMedium, source.utmCampaign].filter(Boolean).join('/');
  if (utmChain) {
    parts.push(`UTM:${utmChain}`);
  } else if (source.utmTerm || source.utmContent) {
    parts.push(`UTM:${[source.utmTerm, source.utmContent].filter(Boolean).join('/')}`);
  }

  return parts.length > 0 ? parts.join(' | ') : 'Direct/Organic';
}

/**
 * Build schema-aligned tracking payload matching Apps Script Events headers.
 */
export function createTrackingEvent(event, details, attribution, now, eventId) {
  if (!TRACKED_EVENTS.has(event)) {
    throw new TypeError(`Unsupported tracking event: ${event}`);
  }
  if (typeof eventId !== 'string' || !eventId.trim()) {
    throw new TypeError('Tracking event requires an event ID');
  }

  const source = attribution || EMPTY_ATTRIBUTION;
  const info = details || {};
  return {
    eventId,
    event,
    timestamp: new Date(now).toISOString(),
    page: info.page || '/',
    gclid: source.gclid || '',
    utmSource: source.utmSource || '',
    utmMedium: source.utmMedium || '',
    utmCampaign: source.utmCampaign || '',
    utmTerm: source.utmTerm || '',
    utmContent: source.utmContent || '',
    referrer: info.referrer || '-',
    device: info.device || '-',
    ip: info.ip || '-',
  };
}

/**
 * Send tracking payload non-blockingly using sendBeacon first, keepalive fetch second.
 */
export function queueTrackingPayload(endpoint, payload, transport) {
  if (!endpoint || !transport) return false;

  try {
    if (typeof transport.sendBeacon === 'function' && transport.sendBeacon(endpoint, payload)) {
      return true;
    }
  } catch (_) {}

  try {
    if (typeof transport.fetchKeepalive !== 'function') return false;
    Promise.resolve(transport.fetchKeepalive(endpoint, payload)).catch(() => {});
    return true;
  } catch (_) {
    return false;
  }
}

/**
 * Detect likely crawlers / automated headless browsers so logs stay human-only.
 */
export function isAutomatedVisitor(nav = typeof navigator !== 'undefined' ? navigator : null) {
  if (!nav) return true;
  if (nav.webdriver === true) return true;
  const ua = nav.userAgent || '';
  return /googlebot|adsbot-google|mediapartners-google|bingbot|bingpreview|slurp|duckduckbot|baiduspider|yandexbot|ahrefsbot|semrushbot|bytespider|petalbot|headlesschrome|phantomjs|puppeteer|playwright|lighthouse|pagespeed|gtmetrix/i.test(ua);
}

/**
 * Build compact OS / form-factor / viewport / browser string for telemetry inspection.
 */
export function getDeviceLabel(nav = typeof navigator !== 'undefined' ? navigator : null, win = typeof window !== 'undefined' ? window : null) {
  const ua = (nav && nav.userAgent) || '';
  let os = 'Desktop';
  if (/iPhone/i.test(ua)) os = 'iPhone';
  else if (/iPad/i.test(ua)) os = 'iPad';
  else if (/Android/i.test(ua)) os = 'Android';
  else if (/Windows NT/i.test(ua)) os = 'Windows';
  else if (/Macintosh|Mac OS X/i.test(ua)) os = 'Mac';
  else if (/Linux/i.test(ua)) os = 'Linux';

  let browser = '';
  if (/SamsungBrowser/i.test(ua)) browser = 'Samsung';
  else if (/Edg/i.test(ua)) browser = 'Edge';
  else if (/Chrome|CriOS/i.test(ua)) browser = 'Chrome';
  else if (/Safari/i.test(ua)) browser = 'Safari';
  else if (/Firefox|FxiOS/i.test(ua)) browser = 'Firefox';

  let type = 'Desktop';
  if (/(tablet|ipad|playbook|silk)|(android(?!.*mobi))/i.test(ua)) type = 'Tablet';
  else if (/Mobile|Android|iP(hone|od)|IEMobile|BlackBerry|Kindle/i.test(ua)) type = 'Mobile';

  const width = win && win.innerWidth ? win.innerWidth : 0;
  const height = win && win.innerHeight ? win.innerHeight : 0;
  const sizePart = width && height ? ` (${width}x${height})` : '';
  const browserPart = browser ? ` · ${browser}` : '';
  return `${os} · ${type}${sizePart}${browserPart}`;
}

/**
 * Debounce duplicate WhatsApp click events within 3 seconds in the same session.
 */
export function isRecentWhatsAppClick(now, storage, key = DEFAULT_WA_CLICK_KEY, debounceMs = 3000) {
  try {
    const prev = Number(storage?.getItem?.(key));
    if (Number.isFinite(prev) && now - prev < debounceMs && now >= prev) {
      return true;
    }
    storage?.setItem?.(key, String(now));
  } catch (_) {}
  return false;
}
