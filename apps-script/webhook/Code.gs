/**
 * Agung Perkasa Borepile — Public Beacon Webhook Collector
 *
 * Deploy as Web App:
 *   Execute as: Me (Owner)
 *   Who has access: Anyone (Anonymous)
 *
 * Script Properties:
 *   - SHEET_ID (required if standalone; optional if bound directly to the Spreadsheet)
 */

var WEBHOOK_EVENT_HEADERS_ = [
  'eventId', 'event', 'timestamp', 'page', 'gclid', 'utmSource', 'utmMedium',
  'utmCampaign', 'utmTerm', 'utmContent', 'ip', 'referrer', 'device',
  'linkedLeadId', 'reviewState'
];

var ALLOWED_WEBHOOK_EVENTS_ = {
  LANDING: true,
  CLICK_WA: true,
  CLICK_PHONE: true,
  SCROLL_25: true,
  SCROLL_50: true,
  SCROLL_75: true,
  SCROLL_90: true,
  SCROLL_100: true,
  SCROLL: true
};

function doGet() {
  return ContentService.createTextOutput(JSON.stringify({
    ok: true,
    service: 'Agung Perkasa Borepile Webhook Collector',
    status: 'READY'
  })).setMimeType(ContentService.MimeType.JSON);
}

function doPost(e) {
  try {
    var rawBody = (e && e.postData && e.postData.contents) ? String(e.postData.contents) : '';
    if (!rawBody) {
      return jsonWebhookResponse_({ ok: false, error: 'Empty payload' });
    }

    var parsed = JSON.parse(rawBody);
    var items = Array.isArray(parsed)
      ? parsed
      : (parsed && Array.isArray(parsed.events) ? parsed.events : [parsed]);

    var validRows = [];
    for (var i = 0; i < items.length && i < 20; i++) {
      var normalized = normalizeWebhookEvent_(items[i]);
      if (normalized) validRows.push(normalized);
    }

    if (!validRows.length) {
      return jsonWebhookResponse_({ ok: true, saved: 0 });
    }

    var lock = LockService.getScriptLock();
    var hasLock = lock.tryLock(10000);
    if (!hasLock) {
      return jsonWebhookResponse_({ ok: false, error: 'Server busy, retry later' });
    }
    try {
      var sheet = getWebhookEventsSheet_();
      var recentIds = getRecentEventIdMap_(sheet);
      var rowsToInsert = [];

      validRows.forEach(function (ev) {
        if (!recentIds[ev.eventId]) {
          recentIds[ev.eventId] = true;
          rowsToInsert.push([
            ev.eventId,
            ev.event,
            ev.timestamp,
            ev.page,
            ev.gclid,
            ev.utmSource,
            ev.utmMedium,
            ev.utmCampaign,
            ev.utmTerm,
            ev.utmContent,
            ev.ip,
            ev.referrer,
            ev.device,
            '',
            'NEW'
          ]);
        }
      });

      if (rowsToInsert.length > 0) {
        sheet.getRange(sheet.getLastRow() + 1, 1, rowsToInsert.length, WEBHOOK_EVENT_HEADERS_.length)
          .setValues(rowsToInsert);
      }

      return jsonWebhookResponse_({ ok: true, saved: rowsToInsert.length });
    } finally {
      if (hasLock) {
        try { lock.releaseLock(); } catch (_) {}
      }
    }
  } catch (err) {
    Logger.log('Webhook error: ' + err);
    return jsonWebhookResponse_({ ok: false, error: 'Invalid webhook payload' });
  }
}

function normalizeWebhookEvent_(raw) {
  if (!raw || typeof raw !== 'object' || Array.isArray(raw)) return null;
  var eventName = String(raw.event || '').trim().toUpperCase();
  if (!ALLOWED_WEBHOOK_EVENTS_[eventName]) return null;

  var ts = raw.timestamp ? new Date(String(raw.timestamp)) : new Date();
  var isoTs = isFinite(ts.getTime()) ? ts.toISOString() : new Date().toISOString();

  return {
    eventId: clampWebhookStr_(raw.eventId, 128) || ('EV-' + Utilities.getUuid()),
    event: eventName,
    timestamp: isoTs,
    page: clampWebhookStr_(raw.page, 300) || '/',
    gclid: clampWebhookStr_(raw.gclid, 512),
    utmSource: clampWebhookStr_(raw.utmSource, 128),
    utmMedium: clampWebhookStr_(raw.utmMedium, 128),
    utmCampaign: clampWebhookStr_(raw.utmCampaign, 200),
    utmTerm: clampWebhookStr_(raw.utmTerm, 200),
    utmContent: clampWebhookStr_(raw.utmContent, 200),
    ip: clampWebhookStr_(raw.ip, 64) || '-',
    referrer: clampWebhookStr_(raw.referrer, 500) || '-',
    device: clampWebhookStr_(raw.device, 256) || '-'
  };
}

function clampWebhookStr_(val, maxLen) {
  if (val === undefined || val === null) return '';
  var s = String(val).replace(/[\r\n]+/g, ' ').trim();
  if (/^[=+@]/.test(s) || /^-[^0-9.]/.test(s)) {
    s = "'" + s;
  }
  return s.length > maxLen ? s.slice(0, maxLen) : s;
}

var DEFAULT_WEBHOOK_SHEET_ID_ = '1qs1C1b2H3IJUeDhM7o70jdSBEiPGEPA7UBpkLZ7K27w';

function getWebhookEventsSheet_() {
  var sheetId = String(PropertiesService.getScriptProperties().getProperty('SHEET_ID') || DEFAULT_WEBHOOK_SHEET_ID_).trim();
  var ss = sheetId ? SpreadsheetApp.openById(sheetId) : SpreadsheetApp.getActiveSpreadsheet();
  if (!ss) throw new Error('SHEET_ID is not configured.');

  var sheet = ss.getSheetByName('Events');
  if (!sheet) {
    sheet = ss.insertSheet('Events');
  }
  if (sheet.getLastRow() === 0) {
    sheet.getRange(1, 1, 1, WEBHOOK_EVENT_HEADERS_.length).setValues([WEBHOOK_EVENT_HEADERS_]);
    sheet.setFrozenRows(1);
  }
  return sheet;
}

function getRecentEventIdMap_(sheet) {
  var map = {};
  var lastRow = sheet.getLastRow();
  if (lastRow <= 1) return map;
  var startRow = Math.max(2, lastRow - 150);
  var numRows = lastRow - startRow + 1;
  var ids = sheet.getRange(startRow, 1, numRows, 1).getValues();
  for (var i = 0; i < ids.length; i++) {
    var id = String(ids[i][0] || '').trim();
    if (id) map[id] = true;
  }
  return map;
}

function jsonWebhookResponse_(obj) {
  return ContentService.createTextOutput(JSON.stringify(obj))
    .setMimeType(ContentService.MimeType.JSON);
}
