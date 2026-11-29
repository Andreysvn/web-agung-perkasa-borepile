// Global non-blocking tracking & contextual WhatsApp CTA injector for Agung Perkasa Borepile
import config from '../data/config.json';
import {
  DEFAULT_ATTRIBUTION_KEY,
  captureAttribution,
  createTrackingEvent,
  formatAttributionRef,
  getDeviceLabel,
  isAutomatedVisitor,
  isRecentWhatsAppClick,
  queueTrackingPayload,
} from './gclid-attribution.js';

const WHATSAPP_URL_RE = /(?:^https?:\/\/)?(?:(?:www|api|chat)\.)?(?:wa\.me|whatsapp\.com)/i;
const SESSION_REFERRER_KEY = 'apb_referrer';
const WEBHOOK_OVERRIDE_KEY = 'apb_webhook_url';

function resolveWebhookUrl() {
  try {
    if (typeof window !== 'undefined' && typeof window.__APB_WEBHOOK_URL__ === 'string' && window.__APB_WEBHOOK_URL__.trim()) {
      return window.__APB_WEBHOOK_URL__.trim();
    }
    const localOverride = localStorage.getItem(WEBHOOK_OVERRIDE_KEY);
    if (localOverride && localOverride.trim()) return localOverride.trim();
  } catch (_) {}
  return typeof config.trackingWebhookUrl === 'string' ? config.trackingWebhookUrl.trim() : '';
}

function readStoredAttribution() {
  try {
    const saved = localStorage.getItem(DEFAULT_ATTRIBUTION_KEY);
    if (saved) return JSON.parse(saved);
  } catch (_) {}
  return null;
}

function initAttribution() {
  const attribution = captureAttribution(window.location.search, Date.now(), readStoredAttribution());
  try {
    localStorage.setItem(DEFAULT_ATTRIBUTION_KEY, JSON.stringify(attribution));
    if (document.referrer && !document.referrer.includes(window.location.hostname)) {
      sessionStorage.setItem(SESSION_REFERRER_KEY, document.referrer);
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

/**
 * Derive concise Indonesian page topic for contextual WhatsApp copy.
 */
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
  if (path === '/kebijakan-privasi') return 'Layanan Resmi Agung Perkasa Borepile';

  if (path.startsWith('/artikel/')) {
    const h1 = document.querySelector('h1')?.textContent?.trim();
    if (h1) return h1;
    const slug = path.replace('/artikel/', '');
    if (slug) return formatSlugTitle(slug);
  }

  return 'Bore Pile & Strauss Pile Jabodetabek';
}

function buildContextualMessage(topic, path, refTag) {
  return `Halo Agung Perkasa Borepile, saya ingin konsultasi proyek pondasi ${topic} (halaman: ${path}). (Ref: ${refTag})`;
}

function normalizeWaNumber(rawHref) {
  const fallback = (config.company && config.company.whatsapp) || '6285710277854';
  const match = String(rawHref || '').match(/wa\.me\/(\d+)/i);
  return match ? match[1] : fallback;
}

function appendRefToUrl(rawUrl, path, refTag) {
  try {
    const url = new URL(rawUrl, window.location.origin);
    if (!WHATSAPP_URL_RE.test(url.href)) return rawUrl;

    const existingText = url.searchParams.get('text') || '';
    const cleanText = existingText.includes('(Ref:')
      ? existingText
      : (existingText
        ? `${existingText.trim()}\n\nHalaman: ${path}\n(Ref: ${refTag})`
        : buildContextualMessage(getPageTopic(path), path, refTag));

    const number = normalizeWaNumber(url.href);
    return `https://wa.me/${number}?text=${encodeURIComponent(cleanText)}`;
  } catch (_) {
    return rawUrl;
  }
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
  const refTag = formatAttributionRef(attribution);
  const webhookUrl = resolveWebhookUrl();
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
      const scrollSuffix = maxScrollPct > 0 ? ` · Scroll ${maxScrollPct}%` : '';
      const referrer = (() => {
        try {
          return sessionStorage.getItem(SESSION_REFERRER_KEY) || document.referrer || '-';
        } catch (_) {
          return document.referrer || '-';
        }
      })();

      const payload = createTrackingEvent(
        eventName,
        {
          page: path,
          ip: '-',
          referrer,
          device: `${getDeviceLabel()}${scrollSuffix}`,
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
          headers: { 'Content-Type': 'text/plain' },
          keepalive: true,
          mode: 'no-cors',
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

  const rewriteWhatsAppLinks = () => {
    const message = buildContextualMessage(topic, path, refTag);
    const links = document.querySelectorAll('a[href*="wa.me"], a[href*="whatsapp.com"]');
    links.forEach((link) => {
      const rawHref = link.getAttribute('href') || '';
      if (!rawHref) return;
      const number = normalizeWaNumber(rawHref);
      link.setAttribute('href', `https://wa.me/${number}?text=${encodeURIComponent(message)}`);
      link.dataset.apbContextualWa = '1';
    });
  };

  // Wrap window.open once so calculator buttons (sendToWA) & form submissions automatically attach (Ref: ...) and log clicks
  if (!window.__apbWindowOpenWrapped && typeof window.open === 'function') {
    const nativeOpen = window.open.bind(window);
    window.open = function wrappedOpen(url, target, features) {
      let finalUrl = url;
      if (typeof url === 'string' && WHATSAPP_URL_RE.test(url)) {
        finalUrl = appendRefToUrl(url, path, refTag);
        const withinClickWindow = (Date.now() - lastTriggerAt) < 5000;
        const ctaLoc = withinClickWindow && lastTriggerLocation ? lastTriggerLocation : 'calculator_or_form';
        recordWhatsAppLead(ctaLoc);
      }
      return nativeOpen(finalUrl, target, features);
    };
    window.__apbWindowOpenWrapped = true;
  }

  rewriteWhatsAppLinks();

  // Log unique page landing once per browser session per path
  try {
    const landedKey = `apb_landed_${path}`;
    if (!sessionStorage.getItem(landedKey)) {
      sessionStorage.setItem(landedKey, '1');
      sendBeaconLog('LANDING');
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

  // Click interception for all WhatsApp CTAs, calculator buttons, and phone links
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
      const currentNumber = normalizeWaNumber(href);
      const freshMessage = buildContextualMessage(topic, path, refTag);
      link.setAttribute('href', `https://wa.me/${currentNumber}?text=${encodeURIComponent(freshMessage)}`);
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

  // Track WA-forwarding form submissions immediately in case user delays opening popup
  document.addEventListener('submit', (event) => {
    const form = event.target;
    if (!(form instanceof HTMLFormElement)) return;
    if (form.id === 'contactForm' || form.id === 'newsletterForm' || form.id === 'wa-form') {
      lastTriggerLocation = form.id;
      lastTriggerAt = Date.now();
      recordWhatsAppLead(form.id);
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
