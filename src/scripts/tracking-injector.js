// Global non-blocking tracking & telemetry collector for Agung Perkasa Borepile
// Preserves clean, natural WhatsApp chat messages while logging full attribution, device, scroll, and lead events to Webhook & GTM.
import config from '../data/config.json';
import {
  ATTRIBUTION_TTL_MS,
  DEFAULT_ATTRIBUTION_KEY,
  captureAttribution,
  createTrackingEvent,
  getDeviceLabel,
  isAutomatedVisitor,
  isRecentWhatsAppClick,
  queueTrackingPayload,
} from './gclid-attribution.js';

const WHATSAPP_URL_RE = /(?:^https?:\/\/)?(?:(?:www|api|chat)\.)?(?:wa\.me|whatsapp\.com)/i;
const SESSION_REFERRER_KEY = 'apb_referrer';
const PERSISTED_REFERRER_KEY = 'apb_referrer_v2';
const SESSION_ID_KEY = 'apb_sid';
const CF_TRACE_STORAGE_KEY = 'apb_cf_trace_v1';
const CF_TRACE_TTL_MS = 30 * 60 * 1000;
const WEBHOOK_OVERRIDE_KEY = 'apb_webhook_url';

export function parseCloudflareTrace(traceText) {
  if (!traceText || typeof traceText !== 'string') return { ip: '-', loc: '' };
  let ip = '';
  let loc = '';
  const lines = traceText.split(/\r?\n/);
  for (let i = 0; i < lines.length; i += 1) {
    const line = lines[i];
    const eqIdx = line.indexOf('=');
    if (eqIdx <= 0) continue;
    const key = line.slice(0, eqIdx).trim();
    const val = line.slice(eqIdx + 1).trim();
    if (key === 'ip' && val && !/\s/.test(val) && val.length <= 64) {
      ip = val;
    } else if (key === 'loc' && /^[A-Z]{2}$/i.test(val)) {
      loc = val.toUpperCase();
    }
  }
  return { ip: ip || '-', loc };
}

function readCachedCfTrace() {
  try {
    const raw = sessionStorage.getItem(CF_TRACE_STORAGE_KEY);
    if (!raw) return { ip: '-', loc: '' };
    const parsed = JSON.parse(raw);
    if (parsed && typeof parsed.ip === 'string' && parsed.ip !== '-' && Number.isFinite(parsed.ts)) {
      if ((Date.now() - parsed.ts) <= CF_TRACE_TTL_MS) {
        return { ip: parsed.ip, loc: typeof parsed.loc === 'string' ? parsed.loc : '' };
      }
    }
  } catch (_) {}
  return { ip: '-', loc: '' };
}

function fetchCloudflareTrace(timeoutMs = 900) {
  try {
    if (typeof fetch !== 'function' || typeof window === 'undefined') {
      return Promise.resolve({ ip: '-', loc: '' });
    }
    const host = (window.location && window.location.hostname) || '';
    if (!host || host === 'localhost' || host === '127.0.0.1') {
      return Promise.resolve({ ip: '-', loc: '' });
    }
    const controller = typeof AbortController === 'function' ? new AbortController() : null;
    const timer = controller ? setTimeout(() => controller.abort(), timeoutMs) : null;
    return fetch('/cdn-cgi/trace', {
      cache: 'no-store',
      credentials: 'same-origin',
      ...(controller ? { signal: controller.signal } : {}),
    })
      .then((res) => (res && res.ok ? res.text() : ''))
      .then((text) => {
        if (timer) clearTimeout(timer);
        const trace = parseCloudflareTrace(text);
        if (trace.ip && trace.ip !== '-') {
          try {
            sessionStorage.setItem(CF_TRACE_STORAGE_KEY, JSON.stringify({
              ip: trace.ip,
              loc: trace.loc,
              ts: Date.now(),
            }));
          } catch (_) {}
        }
        return trace;
      })
      .catch(() => {
        if (timer) clearTimeout(timer);
        return { ip: '-', loc: '' };
      });
  } catch (_) {
    return Promise.resolve({ ip: '-', loc: '' });
  }
}

function resolveWebhookUrl() {
  try {
    if (typeof window !== 'undefined' && typeof window.__APB_WEBHOOK_URL__ === 'string' && window.__APB_WEBHOOK_URL__.trim()) {
      return window.__APB_WEBHOOK_URL__.trim();
    }
    const localOverride = localStorage.getItem(WEBHOOK_OVERRIDE_KEY);
    if (localOverride && localOverride.trim()) return localOverride.trim();
    const host = (typeof window !== 'undefined' && window.location && window.location.hostname) ? window.location.hostname : '';
    if (/(^|\.)agungperkasaborepile\.com$/i.test(host)) {
      return '/api/track';
    }
  } catch (_) {}
  return typeof config.trackingWebhookUrl === 'string' ? config.trackingWebhookUrl.trim() : '';
}

function getOrCreateSessionId() {
  try {
    let sid = sessionStorage.getItem(SESSION_ID_KEY);
    if (!sid) {
      sid = Math.random().toString(36).slice(2, 8);
      sessionStorage.setItem(SESSION_ID_KEY, sid);
    }
    return sid;
  } catch (_) {
    return '';
  }
}

function readStoredAttribution() {
  try {
    const saved = localStorage.getItem(DEFAULT_ATTRIBUTION_KEY);
    if (saved) return JSON.parse(saved);
  } catch (_) {}
  return null;
}

function readExternalReferrer() {
  try {
    const ssRef = sessionStorage.getItem(SESSION_REFERRER_KEY);
    if (ssRef) return ssRef;
    const raw = localStorage.getItem(PERSISTED_REFERRER_KEY);
    if (raw) {
      const parsed = JSON.parse(raw);
      if (parsed && parsed.url && Number.isFinite(parsed.ts) && (Date.now() - parsed.ts) <= ATTRIBUTION_TTL_MS) {
        return parsed.url;
      }
    }
  } catch (_) {}
  return (typeof document !== 'undefined' && document.referrer) ? document.referrer : '-';
}

function initAttribution() {
  const attribution = captureAttribution(window.location.search, Date.now(), readStoredAttribution());
  try {
    localStorage.setItem(DEFAULT_ATTRIBUTION_KEY, JSON.stringify(attribution));
    const docRef = document.referrer || '';
    const isSelf = !docRef || docRef.includes(window.location.hostname);
    if (!isSelf) {
      sessionStorage.setItem(SESSION_REFERRER_KEY, docRef);
      localStorage.setItem(PERSISTED_REFERRER_KEY, JSON.stringify({ url: docRef, ts: Date.now() }));
    }
  } catch (_) {}
  return attribution;
}

function formatSlugTitle(slug) {
  return slug
    .split('-')
    .filter(Boolean)
    .map((word) => word.charAt(0).toUpperCase() + word.slice(1))
    .join(' ');
}

function getPageTopic(pathname) {
  const path = (pathname || '/').replace(/\/+$/, '') || '/';

  const diameterMatch = path.match(/^\/harga\/bore-pile\/(\d+)cm$/);
  if (diameterMatch) {
    return `Bore Pile Diameter ${diameterMatch[1]} cm & Harga 2026`;
  }
  if (path === '/harga/bore-pile-2026') {
    return 'Daftar Harga & Biaya Bore Pile 2026';
  }

  const cityMap = {
    '/jasa/bore-pile/jakarta/cibubur': 'Bore Pile Cibubur, Jakarta Timur',
    '/jasa/bore-pile/jakarta': 'Bore Pile Jakarta',
    '/jasa/bore-pile/bekasi/cikarang': 'Bore Pile Cikarang, Bekasi',
    '/jasa/bore-pile/bekasi': 'Bore Pile Bekasi',
    '/jasa/bore-pile/bogor': 'Bore Pile Bogor',
    '/jasa/bore-pile/depok': 'Bore Pile Depok',
    '/jasa/bore-pile/tangerang/karawaci': 'Bore Pile Karawaci, Tangerang',
    '/jasa/bore-pile/tangerang': 'Bore Pile Tangerang',
    '/jasa/bore-pile/tangerang-selatan/bintaro': 'Bore Pile Bintaro, Tangerang Selatan',
    '/jasa/bore-pile/tangerang-selatan/bsd': 'Bore Pile BSD, Tangerang Selatan',
    '/jasa/bore-pile/tangerang-selatan/ciputat': 'Bore Pile Ciputat, Tangerang Selatan',
    '/jasa/bore-pile/tangerang-selatan/pamulang': 'Bore Pile Pamulang, Tangerang Selatan',
    '/jasa/bore-pile/tangerang-selatan': 'Bore Pile Tangerang Selatan',
    '/jasa/bore-pile/karawang': 'Bore Pile Karawang',
    '/jasa/bore-pile/bandung': 'Bore Pile Bandung',
    '/jasa/bore-pile/semarang': 'Bore Pile Semarang',
    '/jasa/bore-pile/surabaya': 'Bore Pile Surabaya',
    '/jasa/strauss-pile/jakarta': 'Strauss Pile Manual Jakarta',
  };
  if (cityMap[path]) return cityMap[path];

  if (path === '/jasa/bore-pile') return 'Bore Pile Mesin & Mini Crane';
  if (path === '/jasa') return 'Layanan Jasa Bore Pile & Strauss Pile';
  if (path === '/alat/mini-crane') return 'Bore Pile Mesin Mini Crane';
  if (path === '/alat/gawangan') return 'Bore Pile Mesin Gawangan (Akses Terbatas)';
  if (path === '/alat/strauss-pile') return 'Strauss Pile Manual';
  if (path === '/alat') return 'Armada & Peralatan Bore Pile';
  if (path.startsWith('/galeri')) return 'Proyek & Galeri Bore Pile';

  if (path.startsWith('/artikel/')) {
    const h1 = document.querySelector('h1')?.textContent?.trim();
    if (h1) return h1;
    const slug = path.replace('/artikel/', '');
    if (slug) return formatSlugTitle(slug);
  }

  return 'Bore Pile & Strauss Pile Jabodetabek';
}

function pushDataLayerEvent(event, params = {}) {
  window.dataLayer = window.dataLayer || [];
  window.dataLayer.push({ event, ...params });
}

function createEventId() {
  if (typeof window !== 'undefined' && window.crypto?.randomUUID) {
    return window.crypto.randomUUID();
  }
  return `${Date.now()}-${Math.random().toString(36).slice(2, 10)}`;
}

function getCtaLocation(element) {
  if (!element) return 'content';
  if (element.classList.contains('whatsapp-float') || element.classList.contains('apx-wa-float')) {
    return 'floating_button';
  }
  if (element.classList.contains('btn-nav') || element.closest('header, nav')) {
    return 'navbar';
  }
  if (element.classList.contains('btn-wa')) {
    return 'calculator';
  }
  if (element.classList.contains('btn-wa-konsultasi') || element.classList.contains('btn-wa-cta') || element.classList.contains('apx-btn-wa')) {
    return 'cta_box';
  }
  return element.closest('section')?.id || element.closest('footer') ? 'footer' : 'content';
}

function bootTracking() {
  if (typeof window === 'undefined' || window.__apbTrackingInitialized) return;
  window.__apbTrackingInitialized = true;

  const attribution = initAttribution();
  const webhookUrl = resolveWebhookUrl();
  const usesEdgeProxy = typeof webhookUrl === 'string' && webhookUrl.indexOf('/api/track') !== -1;
  const sessionId = getOrCreateSessionId();
  let cfState = usesEdgeProxy ? { ip: '-', loc: '' } : readCachedCfTrace();
  const cfTracePromise = usesEdgeProxy
    ? Promise.resolve(cfState)
    : ((cfState.ip && cfState.ip !== '-')
        ? Promise.resolve(cfState)
        : fetchCloudflareTrace(900).then((trace) => {
            if (trace && trace.ip && trace.ip !== '-') cfState = trace;
            return cfState;
          }));
  const path = window.location.pathname || '/';
  const topic = getPageTopic(path);

  let maxScrollPct = 0;
  let lastTriggerLocation = '';
  let lastTriggerAt = 0;

  const measureScrollPct = () => {
    const docEl = document.documentElement;
    const scrollable = docEl.scrollHeight - window.innerHeight;
    if (scrollable <= 0) return 0;

    const footer = document.querySelector('footer, .footer');
    const footerInView = footer ? footer.getBoundingClientRect().top <= window.innerHeight : false;
    const atBottom = (window.innerHeight + window.scrollY) >= (docEl.scrollHeight - 100);
    let pct = Math.min(100, Math.round((window.scrollY / scrollable) * 100));
    if (atBottom || footerInView || pct >= 95) pct = 100;
    if (pct > maxScrollPct) maxScrollPct = pct;
    return pct;
  };

  const sendBeaconLog = (eventName) => {
    try {
      if (isAutomatedVisitor()) return;
      measureScrollPct();
      const sidSuffix = sessionId ? ` · S:${sessionId}` : '';
      const scrollSuffix = maxScrollPct > 0 ? ` · Scroll ${maxScrollPct}%` : '';
      const locLabel = cfState && cfState.loc ? (cfState.loc === 'ID' ? 'Indonesia (CF)' : `${cfState.loc} (CF)`) : '';
      const locSuffix = locLabel ? ` · Loc:${locLabel}` : '';
      const referrer = readExternalReferrer() || '-';

      const payload = createTrackingEvent(
        eventName,
        {
          page: path,
          ip: (cfState && cfState.ip) ? cfState.ip : '-',
          referrer,
          device: `${getDeviceLabel()}${sidSuffix}${scrollSuffix}${locSuffix}`,
        },
        attribution,
        Date.now(),
        createEventId()
      );

      queueTrackingPayload(webhookUrl, JSON.stringify(payload), {
        sendBeacon: navigator.sendBeacon
          ? (url, body) => navigator.sendBeacon(url, body)
          : null,
        fetchKeepalive: (url, body) => fetch(url, {
          method: 'POST',
          body,
          headers: { 'Content-Type': 'text/plain;charset=UTF-8' },
          keepalive: true,
          mode: url.startsWith('/') ? 'same-origin' : 'no-cors',
        }),
      });
    } catch (_) {}
  };

  const recordWhatsAppLead = (location) => {
    if (isRecentWhatsAppClick(Date.now(), window.sessionStorage)) return;
    pushDataLayerEvent('generate_lead', {
      contact_method: 'whatsapp',
      cta_location: location || 'content',
      page_topic: topic,
      page_path: path,
    });
    sendBeaconLog('CLICK_WA');
  };

  // Wrap window.open once to log calculator/form WA clicks WITHOUT modifying the clean chat message
  if (!window.__apbWindowOpenWrapped && typeof window.open === 'function') {
    const nativeOpen = window.open.bind(window);
    window.open = function wrappedOpen(url, target, features) {
      if (typeof url === 'string' && WHATSAPP_URL_RE.test(url)) {
        const withinClickWindow = (Date.now() - lastTriggerAt) < 5000;
        const ctaLoc = withinClickWindow && lastTriggerLocation ? lastTriggerLocation : 'calculator_or_form';
        recordWhatsAppLead(ctaLoc);
      }
      return nativeOpen(url, target, features);
    };
    window.__apbWindowOpenWrapped = true;
  }

  // Log unique page landing once per browser session per path (wait briefly for free Cloudflare /cdn-cgi/trace IP)
  try {
    const landedKey = `apb_landed_${path}`;
    if (!sessionStorage.getItem(landedKey)) {
      let landingFlushed = false;
      const flushLanding = () => {
        if (landingFlushed) return;
        landingFlushed = true;
        try {
          if (sessionStorage.getItem(landedKey)) return;
          sessionStorage.setItem(landedKey, '1');
        } catch (_) {}
        sendBeaconLog('LANDING');
      };

      if (usesEdgeProxy || (cfState && cfState.ip && cfState.ip !== '-')) {
        flushLanding();
      } else {
        cfTracePromise.then(flushLanding);
        window.addEventListener('pagehide', flushLanding, { once: true });
      }
    }
  } catch (_) {}

  // Scroll depth tracking (GA4/GTM + Dashboard thresholds 25/50/75/90/100; GTM also receives 80%)
  const reachedThresholds = new Set();
  const thresholds = [25, 50, 75, 80, 90, 100];
  const sheetBeaconMap = {
    25: 'SCROLL_25',
    50: 'SCROLL_50',
    75: 'SCROLL_75',
    90: 'SCROLL_90',
    100: 'SCROLL_100',
  };

  const onScrollCheck = () => {
    const pct = measureScrollPct();
    if (pct <= 0) return;

    for (let i = 0; i < thresholds.length; i += 1) {
      const milestone = thresholds[i];
      if (pct >= milestone && !reachedThresholds.has(milestone)) {
        reachedThresholds.add(milestone);
        pushDataLayerEvent('scroll', {
          percent_scrolled: milestone,
          scroll_depth_threshold: milestone,
          page_location: window.location.href,
          page_path: path,
        });
        pushDataLayerEvent('scroll_depth', {
          percent: milestone,
          depth: milestone,
          page_path: path,
        });
        pushDataLayerEvent(`scroll_${milestone}`, {
          percent: milestone,
          page_path: path,
        });

        const sheetEvent = sheetBeaconMap[milestone];
        if (sheetEvent) sendBeaconLog(sheetEvent);
      }
    }

    if (reachedThresholds.size === thresholds.length) {
      window.removeEventListener('scroll', onScrollCheck);
    }
  };

  window.addEventListener('scroll', onScrollCheck, { passive: true });
  setTimeout(onScrollCheck, 500);

  // Click interception for all WhatsApp CTAs, calculator buttons, and phone links (leaves WA message text untouched)
  document.addEventListener('click', (event) => {
    const target = event.target;
    if (!(target instanceof Element)) return;

    const calcBtn = target.closest('.btn-wa');
    if (calcBtn) {
      lastTriggerLocation = 'calculator';
      lastTriggerAt = Date.now();
      return;
    }

    const link = target.closest('a');
    if (!link) return;

    const href = link.getAttribute('href') || '';
    if (WHATSAPP_URL_RE.test(href)) {
      recordWhatsAppLead(getCtaLocation(link));
      return;
    }

    if (href.startsWith('tel:')) {
      pushDataLayerEvent('phone_click', {
        cta_location: getCtaLocation(link),
        page_path: path,
      });
      sendBeaconLog('CLICK_PHONE');
    }
  }, true);

  // Track contact/newsletter form trigger location; window.open handles lead logging when opened
  document.addEventListener('submit', (event) => {
    const form = event.target;
    if (!(form instanceof HTMLFormElement)) return;
    if (form.id === 'contactForm' || form.id === 'newsletterForm' || form.id === 'wa-form') {
      lastTriggerLocation = form.id;
      lastTriggerAt = Date.now();
    }
  }, true);
}

if (typeof document !== 'undefined') {
  if (document.readyState === 'loading') {
    document.addEventListener('DOMContentLoaded', bootTracking);
  } else {
    bootTracking();
  }
}
