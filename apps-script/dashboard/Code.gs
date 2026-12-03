/**
 * Agung Perkasa Borepile — Dashboard & CRM Backend (Google Apps Script)
 *
 * Fitur:
 * 1. doPost(e): Penerima beacon event (LANDING, CLICK_WA, CLICK_PHONE, SCROLL_*) ke sheet Events.
 * 2. doGet(e): Menyajikan UI Dasbor Mandiri (Index.html) khusus pemilik.
 * 3. API CRM & Google Ads Offline Conversions (link GCLID <-> Lead, DP, pelunasan, export CSV).
 * 4. setupSheets(): Inisialisasi otomatis tab Events, Leads, dan Audit di Google Spreadsheet.
 */

var EVENT_HEADERS_ = [
  'eventId', 'event', 'timestamp', 'page', 'gclid', 'utmSource', 'utmMedium',
  'utmCampaign', 'utmTerm', 'utmContent', 'ip', 'referrer', 'device',
  'linkedLeadId', 'reviewState'
];
var LEAD_HEADERS_ = [
  'leadId', 'createdAt', 'customerName', 'phone', 'service', 'projectLocation',
  'projectStatus', 'quoteValue', 'source', 'linkedEventId', 'gclid', 'dpValue',
  'dpTimestamp', 'finalServiceValue', 'completionTimestamp', 'adsTransactionId',
  'conversionAction', 'currency', 'conversionState', 'notes'
];
var AUDIT_HEADERS_ = ['auditId', 'timestamp', 'actor', 'action', 'recordType', 'recordId', 'details'];
var MAX_ADJUSTMENT_AGE_MS_ = 54 * 24 * 60 * 60 * 1000;
var FORM_NOTE_FIELDS_ = [
  'address', 'rigId', 'dia', 'depth', 'depthActual', 'points', 'unitPrice',
  'dpVal', 'piutangVal', 'payStatus', 'campaign', 'keyword', 'page', 'soilNotes'
];
var ALLOWED_EVENTS_ = {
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

/**
 * Jalankan fungsi ini satu kali dari editor Apps Script untuk membuat seluruh tab & header.
 */
function setupSheets() {
  var ss = getSpreadsheet_();
  var tables = getTables_();
  [tables.Events.sheet, tables.Leads.sheet, tables.Audit.sheet].forEach(function (sheet) {
    sheet.setFrozenRows(1);
    sheet.getRange(1, 1, 1, sheet.getLastColumn()).setFontWeight('bold');
  });
  var props = PropertiesService.getScriptProperties();
  if (!props.getProperty('SHEET_ID')) {
    props.setProperty('SHEET_ID', ss.getId());
  }
  var owner = String(Session.getEffectiveUser().getEmail() || '').trim();
  if (owner && !props.getProperty('OWNER_EMAIL')) {
    props.setProperty('OWNER_EMAIL', owner);
  }
  if (!props.getProperty('CONVERSION_ACTION')) {
    props.setProperty('CONVERSION_ACTION', 'offline (Upload)');
  }
  return {
    ok: true,
    spreadsheetId: ss.getId(),
    ownerEmail: props.getProperty('OWNER_EMAIL') || '',
    sheets: ['Events', 'Leads', 'Audit']
  };
}

function doGet(e) {
  if (e && e.parameter && e.parameter.action === 'reset_clean_slate_confirmed') {
    assertOwner_();
    var res = resetAllData();
    return ContentService.createTextOutput(JSON.stringify(res)).setMimeType(ContentService.MimeType.JSON);
  }
  if (e && e.parameter && e.parameter.action === 'reset_keep_fb_confirmed') {
    assertOwner_();
    var resKeep = resetAllDataKeepFacebook();
    return ContentService.createTextOutput(JSON.stringify(resKeep)).setMimeType(ContentService.MimeType.JSON);
  }
  assertOwner_();
  return HtmlService.createHtmlOutputFromFile('Index')
    .setTitle('Agung Perkasa Borepile — Dashboard')
    .setXFrameOptionsMode(HtmlService.XFrameOptionsMode.ALLOWALL);
}

/**
 * Penerima beacon event klik WhatsApp / landing / scroll ke sheet Events.
 */
function doPost(e) {
  try {
    var rawBody = (e && e.postData && e.postData.contents) ? String(e.postData.contents) : '';
    if (!rawBody) {
      return ContentService.createTextOutput(JSON.stringify({ ok: false, error: 'Empty payload' }))
        .setMimeType(ContentService.MimeType.JSON);
    }

    var parsed = JSON.parse(rawBody);
    var items = Array.isArray(parsed)
      ? parsed
      : (parsed && Array.isArray(parsed.events) ? parsed.events : [parsed]);

    var validEvents = [];
    for (var i = 0; i < items.length && i < 20; i++) {
      var item = normalizeIncomingEvent_(items[i]);
      if (item) validEvents.push(item);
    }

    if (!validEvents.length) {
      return ContentService.createTextOutput(JSON.stringify({ ok: true, saved: 0 }))
        .setMimeType(ContentService.MimeType.JSON);
    }

    var savedCount = withLock_(function () {
      var tables = getTables_();
      var existingIds = {};
      tables.Events.rows.forEach(function (row) {
        if (row.eventId) existingIds[String(row.eventId)] = true;
      });

      var rowsToInsert = [];
      validEvents.forEach(function (ev) {
        if (!existingIds[ev.eventId]) {
          existingIds[ev.eventId] = true;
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
        tables.Events.sheet
          .getRange(tables.Events.sheet.getLastRow() + 1, 1, rowsToInsert.length, EVENT_HEADERS_.length)
          .setValues(rowsToInsert);
      }
      return rowsToInsert.length;
    });

    return ContentService.createTextOutput(JSON.stringify({ ok: true, saved: savedCount }))
      .setMimeType(ContentService.MimeType.JSON);
  } catch (error) {
    Logger.log('doPost Error: ' + error);
    return ContentService.createTextOutput(JSON.stringify({ ok: false, error: 'Invalid beacon payload' }))
      .setMimeType(ContentService.MimeType.JSON);
  }
}

function normalizeIncomingEvent_(raw) {
  if (!raw || typeof raw !== 'object' || Array.isArray(raw)) return null;
  var eventName = String(raw.event || '').trim().toUpperCase();
  if (!ALLOWED_EVENTS_[eventName]) return null;

  var ts = raw.timestamp ? new Date(String(raw.timestamp)) : new Date();
  var isoTs = isFinite(ts.getTime()) ? ts.toISOString() : new Date().toISOString();

  return {
    eventId: clampStr_(raw.eventId, 128) || ('EV-' + Utilities.getUuid()),
    event: eventName,
    timestamp: isoTs,
    page: clampStr_(raw.page, 300) || '/',
    gclid: clampStr_(raw.gclid, 512),
    utmSource: clampStr_(raw.utmSource, 128),
    utmMedium: clampStr_(raw.utmMedium, 128),
    utmCampaign: clampStr_(raw.utmCampaign, 200),
    utmTerm: clampStr_(raw.utmTerm, 200),
    utmContent: clampStr_(raw.utmContent, 200),
    ip: clampStr_(raw.ip, 64) || '-',
    referrer: clampStr_(raw.referrer, 500) || '-',
    device: clampStr_(raw.device, 256) || '-'
  };
}

function clampStr_(value, maxLen) {
  if (value === undefined || value === null) return '';
  var s = String(value).replace(/[\r\n]+/g, ' ').trim();
  return s.length > maxLen ? s.slice(0, maxLen) : s;
}

function assertOwner_() {
  var properties = PropertiesService.getScriptProperties();
  var configuredOwner = String(properties.getProperty('OWNER_EMAIL') || '').trim().toLowerCase();
  var activeEmail = String(Session.getActiveUser().getEmail() || '').trim().toLowerCase();

  if (configuredOwner) {
    if (!activeEmail || activeEmail !== configuredOwner) {
      throw publicError_('Anda tidak memiliki izin mengakses dashboard ini.');
    }
    return activeEmail;
  }

  var effectiveEmail = String(Session.getEffectiveUser().getEmail() || '').trim().toLowerCase();
  if (activeEmail && effectiveEmail && activeEmail === effectiveEmail) {
    return activeEmail;
  }
  throw publicError_('OWNER_EMAIL belum dikonfigurasi di Script Properties atau jalankan setupSheets().');
}

function getDashboardData(filterFrom, filterTo) {
  return runApi_(function () {
    var actor = assertOwner_();
    var tables = getTables_();
    var from = filterFrom ? parseTimestamp_(filterFrom, 'filterFrom') : null;
    var to = filterTo ? parseTimestamp_(filterTo, 'filterTo') : null;
    if (from && to && from.getTime() > to.getTime()) {
      throw publicError_('Tanggal mulai tidak boleh lebih besar dari tanggal akhir.');
    }

    var leadNameMap = {};
    var mappedLeads = tables.Leads.rows.map(leadToDashboard_);
    mappedLeads.forEach(function (lead) {
      if (lead.linkedEventId) leadNameMap[lead.linkedEventId] = lead.name;
    });

    var mappedEvents = tables.Events.rows.map(function (ev) {
      var item = eventToDashboard_(ev);
      if (item.eventId && leadNameMap[item.eventId]) {
        item.leadName = leadNameMap[item.eventId];
      }
      return item;
    });

    return {
      ok: true,
      traffic: mappedEvents.filter(function (event) {
        return isWithinRange_(event.timestamp, from, to);
      }),
      crm: mappedLeads.filter(function (lead) {
        return isWithinRange_(lead.createdAt, from, to);
      }),
      audit: tables.Audit.rows.map(auditToDashboard_),
      freshness: {
        traffic: 'LIVE',
        crm: 'LIVE',
        adsSpend: 'PREVIEW DATA',
        seo: 'PREVIEW DATA',
        content: 'PREVIEW DATA',
        armada: 'PREVIEW DATA'
      },
      actor: actor
    };
  });
}

function saveCrmLead(leadData) {
  return runApi_(function () {
    var actor = assertOwner_();
    var input = validateLeadInput_(leadData);
    return withLock_(function () {
      var tables = getTables_();
      var existing = input.id ? findRow_(tables.Leads, 'leadId', input.id) : null;
      if (input.id && !existing) {
        throw publicError_('Prospek tidak ditemukan.');
      }

      var now = new Date().toISOString();
      var leadId = existing ? input.id : 'L-' + Utilities.getUuid();
      var prior = existing ? (existing.values || {}) : {};
      var formNotes = existing ? parseNotes_(prior.notes) : {};
      FORM_NOTE_FIELDS_.forEach(function (field) {
        if (Object.prototype.hasOwnProperty.call(input, field)) {
          formNotes[field] = input[field];
        }
      });
      formNotes.operatorNotes = Object.prototype.hasOwnProperty.call(leadData, 'operatorNotes')
        ? input.operatorNotes
        : (formNotes.operatorNotes || '');
      var leadGclid = Object.prototype.hasOwnProperty.call(leadData, 'gclid')
        ? input.gclid
        : (prior.gclid || '');
      var linkedEventId = prior.linkedEventId || '';
      if (input.source !== 'ADS' && !leadGclid && linkedEventId) {
        var oldEv = findRow_(tables.Events, 'eventId', linkedEventId);
        if (oldEv) {
          var oldEvRow = oldEv.values._row.slice();
          oldEvRow[13] = '';
          oldEvRow[14] = 'NEW';
          writeRow_(tables.Events, oldEv.rowNumber, oldEvRow);
        }
        linkedEventId = '';
      }
      if (input.source === 'ADS' && !linkedEventId && leadGclid && !isDummyGclid_(leadGclid)) {
        for (var i = tables.Events.rows.length - 1; i >= 0; i--) {
          var ev = tables.Events.rows[i];
          if (ev.event === 'CLICK_WA' && ev.gclid === leadGclid && (!ev.linkedLeadId || ev.linkedLeadId === leadId)) {
            linkedEventId = ev.eventId;
            var evRow = ev._row.slice();
            evRow[13] = leadId;
            evRow[14] = 'LINKED';
            writeRow_(tables.Events, ev._rowNumber, evRow);
            break;
          }
        }
      }

      var savedDpTimestamp = input.dpTimestamp || prior.dpTimestamp || '';
      var savedFinalVal = input.status === 'Selesai'
        ? (input.finalServiceValue > 0 ? input.finalServiceValue : input.dealVal)
        : (existing ? (prior.finalServiceValue || 0) : 0);
      var savedCompletionTs = input.status === 'Selesai'
        ? (input.completionTimestamp || prior.completionTimestamp || now)
        : (input.completionTimestamp || prior.completionTimestamp || '');

      var row = [
        leadId,
        existing ? prior.createdAt : now,
        input.name,
        input.phone,
        input.service,
        input.loc,
        input.status,
        input.dealVal,
        input.source,
        linkedEventId,
        leadGclid,
        input.dpVal,
        savedDpTimestamp,
        savedFinalVal,
        savedCompletionTs,
        prior.adsTransactionId || '',
        prior.conversionAction || '',
        prior.currency || 'IDR',
        prior.conversionState || '',
        JSON.stringify(formNotes)
      ];

      writeRow_(tables.Leads, existing ? existing.rowNumber : tables.Leads.sheet.getLastRow() + 1, row);
      audit_(tables.Audit, actor, existing ? 'UPDATE_LEAD' : 'CREATE_LEAD', 'LEAD', leadId, {
        projectStatus: input.status,
        source: input.source
      });
      return { ok: true, lead: leadToDashboard_(rowObject_(tables.Leads, row)) };
    });
  });
}

function getUnlinkedEvents() {
  return runApi_(function () {
    assertOwner_();
    var tables = getTables_();
    return {
      ok: true,
      events: tables.Events.rows
        .filter(function (event) { return !event.linkedLeadId; })
        .map(eventToDashboard_)
    };
  });
}

function linkEventToLead(eventId, leadId) {
  return runApi_(function () {
    var actor = assertOwner_();
    if (!isBoundedString_(eventId, 128) || !isBoundedString_(leadId, 128)) {
      throw publicError_('Event dan prospek harus dipilih.');
    }
    return withLock_(function () {
      var tables = getTables_();
      var event = findRow_(tables.Events, 'eventId', eventId);
      var lead = findRow_(tables.Leads, 'leadId', leadId);
      if (!event) throw publicError_('Event tidak ditemukan.');
      if (event.values.event !== 'CLICK_WA') {
        throw publicError_('Hanya event klik WhatsApp yang dapat dicocokkan ke prospek.');
      }
      if (!lead) throw publicError_('Prospek tidak ditemukan.');
      var linkedLeadId = String(event.values.linkedLeadId || '');
      if (linkedLeadId && linkedLeadId !== leadId) {
        throw publicError_('Event sudah terhubung ke prospek lain. Lepaskan tautan lama terlebih dahulu.');
      }
      if (lead.values.linkedEventId && lead.values.linkedEventId !== eventId) {
        throw publicError_('Prospek sudah memiliki event tertaut. Lepaskan tautan lama terlebih dahulu.');
      }

      var eventRow = event.values._row.slice();
      eventRow[13] = leadId;
      eventRow[14] = 'LINKED';
      writeRow_(tables.Events, event.rowNumber, eventRow);

      var leadRow = lead.values._row.slice();
      leadRow[9] = eventId;
      var evGclid = String(event.values.gclid || '').trim();
      var evNotes = parseNotes_(lead.values.notes);
      if (!evNotes.campaign && event.values.utmCampaign) evNotes.campaign = String(event.values.utmCampaign);
      if (!evNotes.keyword && event.values.utmTerm) evNotes.keyword = String(event.values.utmTerm);
      if (!evNotes.page && event.values.page) evNotes.page = String(event.values.page);
      leadRow[19] = JSON.stringify(evNotes);

      if (evGclid && !isDummyGclid_(evGclid)) {
        leadRow[10] = evGclid;
        leadRow[8] = 'ADS';
        // Auto-queue offline conversion if lead already reached DP Masuk or Selesai before linking
        var convState = {};
        try { convState = parseConversionState_(leadRow[18]); } catch (_) { convState = {}; }
        var txId = String(leadRow[15] || '') || 'TX-' + Utilities.getUuid();
        var convAct = getConversionAction_(lead.values);
        var leadStatus = String(leadRow[6] || '');
        var dpAmount = Number(leadRow[11]) || 0;
        var finalAmount = Number(leadRow[13]) || Number(leadRow[7]) || 0;
        var leadView = leadToDashboard_(rowObject_(tables.Leads, leadRow));
        if (leadStatus === 'DP Masuk' && dpAmount > 0 && !convState.initial) {
          var dpTs = String(leadRow[12] || leadRow[1] || new Date().toISOString());
          convState.initial = createConversionAction_({
            type: 'INITIAL_DP',
            milestone: 'DEPOSIT',
            lead: leadView,
            transactionId: txId,
            conversionAction: convAct,
            value: dpAmount,
            occurredAt: isoString_(dpTs) || new Date().toISOString()
          });
          leadRow[12] = convState.initial.occurredAt;
          leadRow[15] = txId;
          leadRow[16] = convAct;
          leadRow[17] = 'IDR';
          leadRow[18] = JSON.stringify(convState);
        } else if (leadStatus === 'Selesai' && finalAmount > 0) {
          var compTs = isoString_(leadRow[14] || leadRow[1] || new Date().toISOString()) || new Date().toISOString();
          if (!convState.initial && dpAmount > 0) {
            var initTs = isoString_(leadRow[12] || leadRow[1] || compTs) || compTs;
            convState.initial = createConversionAction_({
              type: 'INITIAL_DP',
              milestone: 'DEPOSIT',
              lead: leadView,
              transactionId: txId,
              conversionAction: convAct,
              value: dpAmount,
              occurredAt: initTs
            });
          }
          if (convState.initial && !convState.update) {
            var upd = buildCompletionAction_(leadView, finalAmount, compTs);
            upd.actionId = 'C-' + Utilities.getUuid();
            var blk = adjustmentBlockReason_(convState.initial.occurredAt, compTs);
            upd.status = blk ? 'BLOCKED' : 'PENDING';
            if (blk) upd.blockedReason = blk;
            convState.update = upd;
          } else if (!convState.initial) {
            convState.initial = createConversionAction_({
              type: 'INITIAL_DP',
              milestone: 'PROJECT_COMPLETION',
              lead: leadView,
              transactionId: txId,
              conversionAction: convAct,
              value: finalAmount,
              occurredAt: compTs
            });
          }
          leadRow[13] = finalAmount;
          leadRow[14] = compTs;
          leadRow[15] = txId;
          leadRow[16] = convAct;
          leadRow[17] = 'IDR';
          leadRow[18] = JSON.stringify(convState);
        }
      } else {
        var detectedSrc = classifyTrafficSource_(event.values);
        if (detectedSrc && (!leadRow[8] || leadRow[8] === 'DIRECT')) {
          leadRow[8] = detectedSrc;
        }
      }
      writeRow_(tables.Leads, lead.rowNumber, leadRow);
      audit_(tables.Audit, actor, 'LINK_EVENT', 'EVENT', eventId, { leadId: leadId });
      return { ok: true, eventId: eventId, leadId: leadId };
    });
  });
}

function unlinkEventFromLead(eventId) {
  return runApi_(function () {
    var actor = assertOwner_();
    if (!isBoundedString_(eventId, 128)) {
      throw publicError_('ID event tidak valid.');
    }
    return withLock_(function () {
      var tables = getTables_();
      var event = findRow_(tables.Events, 'eventId', eventId);
      if (event) {
        var evRow = event.values._row.slice();
        evRow[13] = '';
        evRow[14] = 'NEW';
        writeRow_(tables.Events, event.rowNumber, evRow);
      }
      tables.Leads.rows.forEach(function (lead, idx) {
        if (String(lead.linkedEventId || '') === String(eventId)) {
          var lRow = lead._row.slice();
          lRow[9] = '';
          writeRow_(tables.Leads, idx + 2, lRow);
        }
      });
      audit_(tables.Audit, actor, 'UNLINK_EVENT', 'EVENT', eventId, {});
      return { ok: true, eventId: eventId };
    });
  });
}

function deleteCrmLead(leadId) {
  return runApi_(function () {
    var actor = assertOwner_();
    if (!isBoundedString_(leadId, 128)) {
      throw publicError_('ID prospek tidak valid.');
    }
    return withLock_(function () {
      var tables = getTables_();
      var lead = findRow_(tables.Leads, 'leadId', leadId);
      if (!lead) throw publicError_('Prospek tidak ditemukan atau sudah dihapus.');
      tables.Events.rows.forEach(function (ev, idx) {
        if (String(ev.linkedLeadId || '') === String(leadId)) {
          var evRow = ev._row.slice();
          evRow[13] = '';
          evRow[14] = 'NEW';
          writeRow_(tables.Events, idx + 2, evRow);
        }
      });
      tables.Leads.sheet.deleteRow(lead.rowNumber);
      audit_(tables.Audit, actor, 'DELETE_LEAD', 'LEAD', leadId, { name: lead.values.customerName });
      return { ok: true, leadId: leadId };
    });
  });
}

function recordDeposit(leadId, amount, occurredAt) {
  return runApi_(function () {
    var actor = assertOwner_();
    var value = positiveAmount_(amount, 'DP');
    var timestamp = validateConversionTimestamp_(occurredAt);
    return withLock_(function () {
      var tables = getTables_();
      var row = findRow_(tables.Leads, 'leadId', leadId);
      if (!row) throw publicError_('Prospek tidak ditemukan.');
      var adsLead = assertAdsLead_(tables, row.values);
      var conversionAction = getConversionAction_(row.values);
      var state = parseConversionState_(row.values.conversionState);
      if (state.initial) {
        if (Number(state.initial.conversionValue) === value && state.initial.occurredAt === timestamp) {
          return { ok: true, action: sanitizeAction_(state.initial) };
        }
        throw publicError_('DP awal sudah tercatat. Nilai atau waktunya tidak dapat diganti tanpa meninjau konversi yang sudah ada.');
      }

      var transactionId = String(adsLead.adsTransactionId || '') || 'TX-' + Utilities.getUuid();
      var action = createConversionAction_({
        type: 'INITIAL_DP',
        milestone: 'DEPOSIT',
        lead: adsLead,
        transactionId: transactionId,
        conversionAction: conversionAction,
        value: value,
        occurredAt: timestamp
      });
      state.initial = action;
      var leadRow = row.values._row.slice();
      leadRow[11] = value;
      leadRow[12] = timestamp;
      leadRow[15] = transactionId;
      leadRow[16] = conversionAction;
      leadRow[17] = 'IDR';
      leadRow[18] = JSON.stringify(state);
      writeRow_(tables.Leads, row.rowNumber, leadRow);
      audit_(tables.Audit, actor, 'RECORD_DEPOSIT', 'LEAD', leadId, {
        value: value,
        occurredAt: timestamp,
        transactionId: transactionId
      });
      return { ok: true, action: sanitizeAction_(action) };
    });
  });
}

function recordProjectCompletion(leadId, finalServiceValue, completedAt) {
  return runApi_(function () {
    var actor = assertOwner_();
    var value = positiveAmount_(finalServiceValue, 'Nilai final proyek');
    var timestamp = validateConversionTimestamp_(completedAt);
    return withLock_(function () {
      var tables = getTables_();
      var row = findRow_(tables.Leads, 'leadId', leadId);
      if (!row) throw publicError_('Prospek tidak ditemukan.');
      var adsLead = assertAdsLead_(tables, row.values);
      var conversionAction = getConversionAction_(row.values);
      var state = parseConversionState_(row.values.conversionState);
      var transactionId = String(adsLead.adsTransactionId || '') || 'TX-' + Utilities.getUuid();
      var action;
      if (state.initial) {
        var completedAction = buildCompletionAction_({
          leadId: adsLead.leadId,
          gclid: adsLead.gclid,
          adsTransactionId: transactionId,
          conversionAction: conversionAction,
          currency: 'IDR'
        }, value, timestamp);
        var previousUpdate = state.update;
        if (previousUpdate &&
            Number(previousUpdate.conversionValue) === value &&
            previousUpdate.occurredAt === timestamp) {
          return { ok: true, action: sanitizeAction_(previousUpdate) };
        }
        completedAction.actionId = 'C-' + Utilities.getUuid();
        var blockedReason = adjustmentBlockReason_(state.initial.occurredAt, timestamp);
        completedAction.status = blockedReason ? 'BLOCKED' : 'PENDING';
        if (blockedReason) completedAction.blockedReason = blockedReason;
        action = completedAction;
        state.update = action;
      } else {
        action = createConversionAction_({
          type: 'INITIAL_DP',
          milestone: 'PROJECT_COMPLETION',
          lead: adsLead,
          transactionId: transactionId,
          conversionAction: conversionAction,
          value: value,
          occurredAt: timestamp
        });
        state.initial = action;
      }

      var leadRow = row.values._row.slice();
      leadRow[6] = 'Selesai';
      leadRow[13] = value;
      leadRow[14] = timestamp;
      leadRow[15] = transactionId;
      leadRow[16] = conversionAction;
      leadRow[17] = 'IDR';
      leadRow[18] = JSON.stringify(state);
      writeRow_(tables.Leads, row.rowNumber, leadRow);
      audit_(tables.Audit, actor, 'RECORD_COMPLETION', 'LEAD', leadId, {
        value: value,
        completedAt: timestamp,
        transactionId: transactionId,
        actionType: action.type
      });
      return { ok: true, action: sanitizeAction_(action) };
    });
  });
}

function getPendingAdsActions() {
  return runApi_(function () {
    assertOwner_();
    var tables = getTables_();
    var actions = [];
    tables.Leads.rows.forEach(function (row) {
      if ((!row.linkedEventId && row.source !== 'ADS') || isDummyGclid_(row.gclid)) return;
      var state = {};
      try { state = parseConversionState_(row.conversionState); } catch (_) { return; }
      ['initial', 'update'].forEach(function (key) {
        var action = state[key];
        if (action && (action.status === 'PENDING' || action.status === 'BLOCKED') &&
            action.gclid === row.gclid && action.transactionId === row.adsTransactionId) {
          actions.push(sanitizeAction_(action));
        }
      });
    });
    actions.sort(function (a, b) {
      return new Date(a.occurredAt).getTime() - new Date(b.occurredAt).getTime();
    });
    return { ok: true, actions: actions };
  });
}

function markAdsActionExported(actionId, exportedAt, operatorNote) {
  return runApi_(function () {
    var actor = assertOwner_();
    if (!isBoundedString_(actionId, 128)) throw publicError_('Conversion action ID is required.');
    var timestamp = validateConversionTimestamp_(exportedAt);
    var note = cleanString_(operatorNote, 1000);
    return withLock_(function () {
      var tables = getTables_();
      for (var index = 0; index < tables.Leads.rows.length; index += 1) {
        var row = tables.Leads.rows[index];
        var state = {};
        try { state = parseConversionState_(row.conversionState); } catch (_) { continue; }
        var matchKey = state.initial && state.initial.actionId === actionId
          ? 'initial'
          : (state.update && state.update.actionId === actionId ? 'update' : '');
        if (!matchKey) continue;
        var action = state[matchKey];
        if (action.status !== 'PENDING') {
          throw publicError_('Hanya konversi berstatus PENDING yang dapat ditandai sebagai impor manual.');
        }
        action.status = 'PREPARED_BY_OWNER';
        action.exportedAt = timestamp;
        action.operatorNote = note;
        var leadRow = row._row.slice();
        leadRow[18] = JSON.stringify(state);
        writeRow_(tables.Leads, index + 2, leadRow);
        audit_(tables.Audit, actor, 'OWNER_MARKED_ADS_EXPORT', 'CONVERSION', actionId, {
          exportedAt: timestamp,
          note: note
        });
        return { ok: true, status: 'PREPARED_BY_OWNER', actionId: actionId };
      }
      throw publicError_('Conversion action tidak ditemukan.');
    });
  });
}

function buildCompletionAction_(lead, finalServiceValue, completedAt) {
  var timestamp = validateConversionTimestamp_(completedAt);
  var value = positiveAmount_(finalServiceValue, 'Nilai final proyek');
  var transactionId = String(lead.adsTransactionId || '') || 'TX-' + String(lead.leadId || 'lead');
  return {
    actionId: '',
    type: 'UPDATE_FINAL_VALUE',
    milestone: 'PROJECT_COMPLETION',
    leadId: String(lead.leadId || lead.id || ''),
    gclid: String(lead.gclid || ''),
    conversionAction: String(lead.conversionAction || ''),
    transactionId: transactionId,
    occurredAt: timestamp,
    conversionValue: value,
    currency: String(lead.currency || 'IDR')
  };
}

function createConversionAction_(options) {
  return {
    actionId: 'C-' + Utilities.getUuid(),
    type: options.type,
    milestone: options.milestone,
    leadId: String(options.lead.leadId || options.lead.id || ''),
    gclid: String(options.lead.gclid || ''),
    conversionAction: options.conversionAction,
    transactionId: options.transactionId,
    occurredAt: options.occurredAt,
    conversionValue: options.value,
    currency: 'IDR',
    status: 'PENDING'
  };
}

function assertAdsLead_(tables, lead) {
  if (isDummyGclid_(lead.gclid)) {
    throw publicError_('Masukkan atau tautkan kode GCLID Google Ads yang valid sebelum menyiapkan konversi.');
  }
  if (lead.linkedEventId) {
    var event = findRow_(tables.Events, 'eventId', lead.linkedEventId);
    if (!event || event.values.event !== 'CLICK_WA' ||
        event.values.linkedLeadId !== lead.leadId ||
        isDummyGclid_(event.values.gclid) ||
        event.values.gclid !== lead.gclid) {
      throw publicError_('Tautan event klik WhatsApp tidak sinkron dengan GCLID prospek.');
    }
  } else if (lead.source !== 'ADS') {
    throw publicError_('Tautkan prospek ke klik WhatsApp ber-GCLID nyata sebelum menyiapkan konversi.');
  }
  return leadToDashboard_(lead);
}

function getConversionAction_(lead) {
  var configured = String(lead.conversionAction || PropertiesService.getScriptProperties().getProperty('CONVERSION_ACTION') || 'offline (Upload)').trim();
  if (configured.length > 200) throw publicError_('Nama conversion action terlalu panjang.');
  return configured;
}

function parseConversionState_(value) {
  if (!value) return {};
  try {
    var state = JSON.parse(String(value));
    return state && typeof state === 'object' && !Array.isArray(state) ? state : {};
  } catch (error) {
    throw publicError_('Status konversi pada Sheet tidak valid. Periksa data sebelum melanjutkan.');
  }
}

function positiveAmount_(value, label) {
  var amount = Number(value);
  if (!isFinite(amount) || amount <= 0) {
    throw publicError_(label + ' harus lebih besar dari nol.');
  }
  return amount;
}

function validateConversionTimestamp_(value) {
  if (typeof value !== 'string' ||
      !/^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}(?:\.\d{1,3})?(?:Z|[+-]\d{2}:\d{2})$/.test(value) ||
      !isFinite(new Date(value).getTime())) {
    throw publicError_('Waktu konversi harus berupa timestamp ISO-8601 dengan zona waktu.');
  }
  return value;
}

function adjustmentBlockReason_(initialAt, completedAt) {
  var initialTime = new Date(initialAt).getTime();
  var completedTime = new Date(completedAt).getTime();
  if (!isFinite(initialTime) || !isFinite(completedTime)) {
    return 'Waktu konversi awal atau penyelesaian tidak valid; tinjau timestamp di Sheet.';
  }
  if (completedTime <= initialTime) {
    return 'Waktu penyelesaian harus setelah konversi DP awal.';
  }
  if (completedTime - initialTime > MAX_ADJUSTMENT_AGE_MS_) {
    return 'Update nilai final melewati jendela penyesuaian 54 hari Google Ads.';
  }
  return '';
}

function sanitizeAction_(action) {
  return {
    actionId: String(action.actionId || ''),
    type: String(action.type || ''),
    milestone: String(action.milestone || ''),
    leadId: String(action.leadId || ''),
    gclid: String(action.gclid || ''),
    conversionAction: String(action.conversionAction || ''),
    transactionId: String(action.transactionId || ''),
    occurredAt: String(action.occurredAt || ''),
    conversionValue: Number(action.conversionValue) || 0,
    currency: String(action.currency || 'IDR'),
    status: String(action.status || 'PENDING'),
    blockedReason: String(action.blockedReason || '')
  };
}

function getSpreadsheet_() {
  var sheetId = String(PropertiesService.getScriptProperties().getProperty('SHEET_ID') || '').trim();
  if (sheetId) return SpreadsheetApp.openById(sheetId);
  var active = SpreadsheetApp.getActiveSpreadsheet();
  if (active) return active;
  throw publicError_('Shared Sheet ID belum dikonfigurasi. Jalankan setupSheets() atau isi SHEET_ID di Script Properties.');
}

function getTables_() {
  var spreadsheet = getSpreadsheet_();
  return {
    Events: getTable_(spreadsheet, 'Events', EVENT_HEADERS_),
    Leads: getTable_(spreadsheet, 'Leads', LEAD_HEADERS_),
    Audit: getTable_(spreadsheet, 'Audit', AUDIT_HEADERS_)
  };
}

function getTable_(spreadsheet, name, headers) {
  var sheet = spreadsheet.getSheetByName(name);
  if (!sheet) {
    sheet = spreadsheet.insertSheet(name);
    sheet.getRange(1, 1, 1, headers.length).setValues([headers]);
  } else {
    var lastColumn = sheet.getLastColumn();
    var actual = lastColumn ? sheet.getRange(1, 1, 1, lastColumn).getValues()[0] : [];
    if (actual.length === 0) {
      sheet.getRange(1, 1, 1, headers.length).setValues([headers]);
    } else if (actual.length !== headers.length || headers.some(function (header, index) {
      return actual[index] !== header;
    })) {
      throw publicError_(name + ' sheet header tidak kompatibel.');
    }
  }

  var lastRow = sheet.getLastRow();
  var rows = lastRow > 1
    ? sheet.getRange(2, 1, lastRow - 1, headers.length).getValues().map(function (values, index) {
      return rowObject_({ headers: headers }, values, index + 2);
    })
    : [];
  return { sheet: sheet, headers: headers, rows: rows };
}

function rowObject_(table, row, rowNumber) {
  var object = {};
  var arrayRow = Array.isArray(row) ? row : (row && Array.isArray(row._row) ? row._row : []);
  table.headers.forEach(function (header, index) { object[header] = arrayRow[index] === undefined ? '' : arrayRow[index]; });
  object._row = arrayRow.slice();
  if (rowNumber) object._rowNumber = rowNumber;
  return object;
}

function findRow_(table, key, value) {
  for (var index = 0; index < table.rows.length; index += 1) {
    if (String(table.rows[index][key] || '') === String(value)) {
      return { values: table.rows[index], rowNumber: index + 2 };
    }
  }
  return null;
}

function writeRow_(table, rowNumber, row) {
  table.sheet.getRange(rowNumber, 1, 1, table.headers.length).setValues([row]);
}

function validateLeadInput_(data) {
  if (!data || typeof data !== 'object' || Array.isArray(data)) {
    throw publicError_('Data prospek tidak valid.');
  }
  var input = {
    id: cleanString_(data.id, 128),
    name: cleanString_(data.name, 200),
    phone: cleanString_(data.phone, 64),
    service: cleanString_(data.service, 120),
    loc: cleanString_(data.loc, 200),
    status: cleanString_(data.status, 32),
    source: cleanString_(data.source, 16),
    gclid: cleanString_(data.gclid, 512),
    dealVal: positiveOrZero_(data.dealVal, 'Nilai proyek'),
    dpVal: positiveOrZero_(data.dpVal, 'Nilai DP'),
    dpTimestamp: cleanString_(data.dpTimestamp, 64),
    finalServiceValue: positiveOrZero_(data.finalServiceValue, 'Nilai final proyek'),
    completionTimestamp: cleanString_(data.completionTimestamp, 64)
  };
  if (!input.name || !input.phone || !input.service || !input.loc) {
    throw publicError_('Nama, WhatsApp, layanan, dan lokasi prospek wajib diisi.');
  }
  if (['Baru', 'Diskusi', 'Survei', 'DP Masuk', 'Selesai', 'Batal'].indexOf(input.status) === -1) {
    throw publicError_('Status prospek tidak valid.');
  }
  if (['ADS', 'SEO', 'MAPS', 'INSTAGRAM', 'TIKTOK', 'FACEBOOK', 'YOUTUBE', 'WHATSAPP', 'LINKEDIN', 'OLX', 'TELEGRAM', 'THREADS', 'DIRECT', 'REFERRAL', 'CAMPAIGN'].indexOf(input.source) === -1) {
    throw publicError_('Sumber prospek tidak valid.');
  }
  FORM_NOTE_FIELDS_.forEach(function (field) {
    if (Object.prototype.hasOwnProperty.call(data, field)) {
      input[field] = typeof data[field] === 'number' ? data[field] : cleanString_(data[field], 512);
    }
  });
  input.operatorNotes = cleanString_(data.operatorNotes, 2000);
  return input;
}

function leadToDashboard_(lead) {
  var notes = parseNotes_(lead.notes);
  return {
    id: String(lead.leadId || ''),
    createdAt: isoString_(lead.createdAt),
    name: String(lead.customerName || ''),
    phone: String(lead.phone || ''),
    service: String(lead.service || ''),
    loc: String(lead.projectLocation || ''),
    status: String(lead.projectStatus || 'Baru'),
    dealVal: Number(lead.quoteValue) || 0,
    source: String(lead.source || 'DIRECT'),
    gclid: String(lead.gclid || ''),
    linkedEventId: String(lead.linkedEventId || ''),
    dpVal: Number(lead.dpValue) || Number(notes.dpVal) || 0,
    dpTimestamp: isoString_(lead.dpTimestamp),
    finalServiceValue: Number(lead.finalServiceValue) || 0,
    completionTimestamp: isoString_(lead.completionTimestamp),
    adsTransactionId: String(lead.adsTransactionId || ''),
    conversionAction: String(lead.conversionAction || ''),
    currency: String(lead.currency || 'IDR'),
    conversionState: String(lead.conversionState || ''),
    address: String(notes.address || ''),
    rigId: String(notes.rigId || ''),
    dia: Number(notes.dia) || 30,
    depth: Number(notes.depth) || 0,
    depthActual: Number(notes.depthActual) || 0,
    points: Number(notes.points) || 0,
    unitPrice: Number(notes.unitPrice) || 0,
    piutangVal: Number(notes.piutangVal) || 0,
    payStatus: String(notes.payStatus || 'Belum Ada'),
    campaign: String(notes.campaign || ''),
    keyword: String(notes.keyword || ''),
    page: String(notes.page || ''),
    soilNotes: String(notes.soilNotes || ''),
    operatorNotes: String(notes.operatorNotes || '')
  };
}

function eventToDashboard_(event) {
  var time = isoString_(event.timestamp);
  var eventType = String(event.event || '');
  var source = classifyTrafficSource_(event);
  var rawDevice = String(event.device || '');
  var locMatch = rawDevice.match(/\s*·\s*Loc:([^·]+)$/i);
  var parsedLoc = locMatch ? String(locMatch[1]).trim() : '';
  var cleanDevice = locMatch ? rawDevice.replace(/\s*·\s*Loc:[^·]+$/i, '').trim() : rawDevice;
  var scrollMatch = cleanDevice.match(/Scroll\s*(\d+)%/i);
  var scrollPct = scrollMatch ? parseInt(scrollMatch[1], 10) : 0;
  if (!scrollPct) {
    if (eventType === 'SCROLL_100') scrollPct = 100;
    else if (eventType === 'SCROLL_90') scrollPct = 90;
    else if (eventType === 'SCROLL_75') scrollPct = 75;
    else if (eventType === 'SCROLL_50') scrollPct = 50;
    else if (eventType === 'SCROLL_25') scrollPct = 25;
  }

  var eventLabel = 'Lihat Halaman';
  if (eventType === 'CLICK_WA') eventLabel = 'Klik WhatsApp';
  else if (eventType === 'CLICK_PHONE') eventLabel = 'Klik Telepon';
  else if (eventType === 'SCROLL_100') eventLabel = 'Scroll 100%';
  else if (eventType === 'SCROLL_90') eventLabel = 'Scroll 90%+';
  else if (eventType === 'SCROLL_75') eventLabel = 'Scroll 75%+';
  else if (eventType === 'SCROLL_50') eventLabel = 'Scroll 50%+';
  else if (eventType === 'SCROLL_25') eventLabel = 'Scroll 25%+';

  return {
    eventId: String(event.eventId || ''),
    timestamp: time,
    time: time,
    event: eventLabel,
    eventType: eventType,
    scrollPct: scrollPct,
    url: String(event.page || ''),
    source: source,
    utmSource: String(event.utmSource || ''),
    utmMedium: String(event.utmMedium || ''),
    campaign: String(event.utmCampaign || ''),
    utmCampaign: String(event.utmCampaign || ''),
    utmTerm: String(event.utmTerm || ''),
    keyword: String(event.utmTerm || ''),
    gclid: String(event.gclid || ''),
    ip: String(event.ip || '-'),
    loc: parsedLoc,
    device: cleanDevice,
    referrer: String(event.referrer || ''),
    leadName: '',
    leadId: String(event.linkedLeadId || ''),
    fraud: false,
    daysAgo: daysAgo_(time)
  };
}

function classifyTrafficSource_(event) {
  var gclid = String(event.gclid || '').trim();
  if (gclid && !isDummyGclid_(gclid)) return 'ADS';

  var utmSource = String(event.utmSource || '').trim().toLowerCase();
  var utmMedium = String(event.utmMedium || '').trim().toLowerCase();
  var rawRef = String(event.referrer || '').trim();
  var host = referrerHost_(rawRef);

  if (utmSource === 'google_maps' || utmSource === 'maps' || utmSource === 'gmb' || utmSource === 'googlemaps' || isGoogleMapsHost_(host, rawRef)) return 'MAPS';

  if (utmMedium === 'organic' && (!utmSource || isSearchEngineName_(utmSource))) return 'SEO';

  var paidMedium = /^(cpc|ppc|paid|paidsearch|paid-search)$/.test(utmMedium);
  if ((utmSource === 'google' && paidMedium) || utmSource === 'google_ads' || utmSource === 'googleads' || utmSource === 'adwords') return 'ADS';

  if (utmSource === 'instagram' || utmSource === 'ig' || utmSource === 'ig_ads' || isInstagramHost_(host)) return 'INSTAGRAM';
  if (utmSource === 'facebook' || utmSource === 'fb' || utmSource === 'fb_ads' || utmSource === 'meta' || isFacebookHost_(host)) return 'FACEBOOK';
  if (utmSource === 'tiktok' || utmSource === 'tt' || isTikTokHost_(host)) return 'TIKTOK';
  if (utmSource === 'youtube' || utmSource === 'yt' || isYouTubeHost_(host)) return 'YOUTUBE';
  if (utmSource === 'whatsapp' || utmSource === 'wa' || isWhatsAppHost_(host)) return 'WHATSAPP';
  if (utmSource === 'linkedin' || utmSource === 'in' || isLinkedInHost_(host)) return 'LINKEDIN';
  if (utmSource === 'olx' || isOlxHost_(host)) return 'OLX';
  if (utmSource === 'telegram' || utmSource === 'tg' || isTelegramHost_(host)) return 'TELEGRAM';
  if (utmSource === 'threads' || isThreadsHost_(host)) return 'THREADS';
  if (utmSource === 'direct') return 'DIRECT';

  var hasCampaign = Boolean(
    utmSource || utmMedium || event.utmCampaign || event.utmTerm || event.utmContent
  );
  if (hasCampaign) return 'CAMPAIGN';

  var inAppSource = classifyInAppDevice_(event.device);
  if (!host || host === 'agungperkasaborepile.com' || /\.agungperkasaborepile\.com$/.test(host)) {
    return inAppSource || 'DIRECT';
  }
  if (isGoogleMapsHost_(host, rawRef)) return 'MAPS';
  if (isSearchEngineHost_(host)) return 'SEO';
  return inAppSource || 'REFERRAL';
}

function classifyInAppDevice_(device) {
  var d = String(device || '').toLowerCase();
  if (!d) return '';
  if (d.indexOf('instagram in-app') !== -1) return 'INSTAGRAM';
  if (d.indexOf('facebook in-app') !== -1) return 'FACEBOOK';
  if (d.indexOf('tiktok in-app') !== -1) return 'TIKTOK';
  if (d.indexOf('whatsapp in-app') !== -1) return 'WHATSAPP';
  return '';
}

function isGoogleMapsHost_(host, rawRef) {
  if (/(^|\.)maps\.google\.[a-z.]+$/.test(host) || /^maps\.app\.goo\.gl$/.test(host)) return true;
  if (/(^|\.)google\.[a-z.]+$/.test(host) && /\/maps(\/|$|\?)/i.test(String(rawRef || ''))) return true;
  return false;
}

function isInstagramHost_(host) {
  return /(^|\.)instagram\.com$/.test(host) || /(^|\.)instagr\.am$/.test(host);
}

function isFacebookHost_(host) {
  return /(^|\.)facebook\.com$/.test(host) || /(^|\.)fb\.com$/.test(host) || /(^|\.)fb\.me$/.test(host) || /(^|\.)messenger\.com$/.test(host);
}

function isTikTokHost_(host) {
  return /(^|\.)tiktok\.com$/.test(host);
}

function isYouTubeHost_(host) {
  return /(^|\.)youtube\.com$/.test(host) || /(^|\.)youtu\.be$/.test(host);
}

function isWhatsAppHost_(host) {
  return /(^|\.)whatsapp\.com$/.test(host) || /(^|\.)wa\.me$/.test(host);
}

function isLinkedInHost_(host) {
  return /(^|\.)linkedin\.com$/.test(host) || /(^|\.)lnkd\.in$/.test(host);
}

function isOlxHost_(host) {
  return /(^|\.)olx\.co\.id$/.test(host) || /(^|\.)olx\.com$/.test(host);
}

function isTelegramHost_(host) {
  return /(^|\.)t\.me$/.test(host) || /(^|\.)telegram\.org$/.test(host);
}

function isThreadsHost_(host) {
  return /(^|\.)threads\.net$/.test(host) || /(^|\.)threads\.com$/.test(host);
}

function referrerHost_(referrer) {
  var raw = String(referrer || '').trim();
  if (/^android-app:\/\//i.test(raw)) {
    var pkg = raw.replace(/^android-app:\/\//i, '').split('/')[0].toLowerCase();
    var appMap = {
      'com.instagram.android': 'instagram.com',
      'com.facebook.katana': 'facebook.com',
      'com.facebook.lite': 'facebook.com',
      'com.facebook.orca': 'messenger.com',
      'com.zhiliaoapp.musically': 'tiktok.com',
      'com.ss.android.ugc.trill': 'tiktok.com',
      'com.google.android.youtube': 'youtube.com',
      'com.whatsapp': 'whatsapp.com',
      'com.whatsapp.w4b': 'whatsapp.com',
      'org.telegram.messenger': 'telegram.org',
      'com.linkedin.android': 'linkedin.com',
      'com.google.android.apps.maps': 'maps.google.com',
      'com.google.android.googlequicksearchbox': 'google.com',
      'com.instagram.barcelona': 'threads.net'
    };
    return appMap[pkg] || '';
  }
  var match = /^https?:\/\/([^/?#]+)/i.exec(raw);
  if (!match) return '';
  return match[1].toLowerCase().replace(/:\d+$/, '').replace(/^www\./, '');
}

function isSearchEngineHost_(host) {
  return /(^|\.)google\.[a-z.]+$/.test(host) ||
    /(^|\.)bing\.com$/.test(host) ||
    /(^|\.)yahoo\.[a-z.]+$/.test(host) ||
    /(^|\.)duckduckgo\.com$/.test(host) ||
    /(^|\.)ecosia\.org$/.test(host) ||
    /(^|\.)yandex\.[a-z.]+$/.test(host) ||
    /(^|\.)baidu\.com$/.test(host) ||
    /(^|\.)search\.brave\.com$/.test(host) ||
    /(^|\.)startpage\.com$/.test(host);
}

function isSearchEngineName_(source) {
  return source === 'google' || source === 'bing' || source === 'yahoo' ||
    source === 'duckduckgo' || source === 'ecosia' || source === 'yandex' ||
    source === 'baidu' || source === 'brave' || source === 'startpage' ||
    isSearchEngineHost_(source);
}

function auditToDashboard_(entry) {
  return {
    id: String(entry.auditId || ''),
    timestamp: isoString_(entry.timestamp),
    actor: String(entry.actor || ''),
    action: String(entry.action || ''),
    recordType: String(entry.recordType || ''),
    recordId: String(entry.recordId || ''),
    details: String(entry.details || '')
  };
}

function audit_(table, actor, action, recordType, recordId, details) {
  table.sheet.appendRow([
    'A-' + Utilities.getUuid(),
    new Date().toISOString(),
    actor,
    action,
    recordType,
    recordId,
    JSON.stringify(details || {})
  ]);
}

function parseNotes_(value) {
  if (!value) return {};
  try {
    var parsed = JSON.parse(String(value));
    if (parsed && typeof parsed === 'object' && !Array.isArray(parsed)) return parsed;
  } catch (error) {
    return { operatorNotes: String(value) };
  }
  return {};
}

function isWithinRange_(value, from, to) {
  if (!from && !to) return true;
  var date = new Date(value);
  if (!isFinite(date.getTime())) return false;
  var toTime = to ? to.getTime() : 0;
  if (to && to.getUTCHours() === 0 && to.getUTCMinutes() === 0 && to.getUTCSeconds() === 0 && to.getUTCMilliseconds() === 0) {
    toTime += 86399999;
  }
  return (!from || date.getTime() >= from.getTime()) && (!to || date.getTime() <= toTime);
}

function parseTimestamp_(value, name) {
  var date = new Date(value);
  if (typeof value !== 'string' || !isFinite(date.getTime())) {
    throw publicError_(name + ' must be a valid timestamp.');
  }
  return date;
}

function isoString_(value) {
  if (value instanceof Date) return value.toISOString();
  if (!value) return '';
  var date = new Date(value);
  return isFinite(date.getTime()) ? date.toISOString() : String(value);
}

function daysAgo_(value) {
  var timestamp = new Date(value).getTime();
  if (!isFinite(timestamp)) return 0;
  var today = new Date();
  today.setHours(0, 0, 0, 0);
  var eventDay = new Date(timestamp);
  eventDay.setHours(0, 0, 0, 0);
  return Math.max(0, Math.floor((today.getTime() - eventDay.getTime()) / 86400000));
}

function isDummyGclid_(value) {
  return !value || value === '-' || /^SIM-/i.test(String(value)) || /SimulasiFraud/i.test(String(value));
}

function cleanString_(value, maxLength) {
  if (value === undefined || value === null) return '';
  if (typeof value !== 'string' && typeof value !== 'number') {
    throw publicError_('Field teks memiliki format tidak valid.');
  }
  var result = String(value).trim();
  if (result.length > maxLength) throw publicError_('Salah satu field teks terlalu panjang.');
  return result;
}

function isBoundedString_(value, maxLength) {
  return typeof value === 'string' && value.trim().length > 0 && value.length <= maxLength;
}

function positiveOrZero_(value, label) {
  var number = value === '' || value === undefined || value === null ? 0 : Number(value);
  if (!isFinite(number) || number < 0) throw publicError_(label + ' harus berupa angka nol atau lebih.');
  return number;
}

function withLock_(callback) {
  var lock = LockService.getScriptLock();
  var hasLock = false;
  try {
    hasLock = lock.tryLock(10000);
    if (!hasLock) {
      throw publicError_('Server sedang sibuk memproses permintaan lain. Silakan coba lagi.');
    }
    return callback();
  } finally {
    if (hasLock) {
      try { lock.releaseLock(); } catch (e) {}
    }
  }
}

function runApi_(callback) {
  try {
    return callback();
  } catch (error) {
    var errorMsg = (error && error.message) ? error.message : String(error);
    Logger.log('API Error: ' + errorMsg);
    return {
      ok: false,
      error: errorMsg
    };
  }
}

function publicError_(message) {
  var error = new Error(message);
  error.isPublic = true;
  return error;
}

function simulateFraudClicks(ip) {
  return runApi_(function () {
    assertOwner_();
    var tables = getTables_();
    var targetIp = ip || '182.253.110.45';
    var now = new Date();
    for (var i = 1; i <= 3; i++) {
      var time = new Date(now.getTime() - (4 - i) * 120000).toISOString();
      var row = [
        'EV-SIM-FRAUD-' + Utilities.getUuid().slice(0, 8),
        'LANDING',
        time,
        '/jasa/bore-pile/jakarta/',
        'Cj0KCQiSimulasiFraudKompetitor' + i,
        'google',
        'cpc',
        'bore_pile_jakarta_mesin',
        'jasa bore pile jakarta',
        '',
        targetIp,
        'https://www.google.com/',
        'Mobile · Android',
        '',
        'NEW'
      ];
      tables.Events.sheet.appendRow(row);
    }
    return { ok: true, ip: targetIp, count: 3 };
  });
}

function resetAllData() {
  return runApi_(function () {
    assertOwner_();
    var tables = getTables_();
    var cleared = { events: 0, leads: 0, audit: 0 };
    if (tables.Events.sheet.getLastRow() > 1) {
      cleared.events = tables.Events.sheet.getLastRow() - 1;
      tables.Events.sheet.deleteRows(2, cleared.events);
    }
    if (tables.Leads.sheet.getLastRow() > 1) {
      cleared.leads = tables.Leads.sheet.getLastRow() - 1;
      tables.Leads.sheet.deleteRows(2, cleared.leads);
    }
    if (tables.Audit.sheet.getLastRow() > 1) {
      cleared.audit = tables.Audit.sheet.getLastRow() - 1;
      tables.Audit.sheet.deleteRows(2, cleared.audit);
    }
    return { ok: true, cleared: cleared };
  });
}

function resetAllDataKeepFacebook() {
  return runApi_(function () {
    assertOwner_();
    var tables = getTables_();
    var cleared = { events: 0, leads: 0, audit: 0, keptEvents: 0 };
    var eventSheet = tables.Events.sheet;
    if (eventSheet.getLastRow() > 1) {
      var totalEvents = eventSheet.getLastRow() - 1;
      var keptRows = tables.Events.rows.filter(function (row) {
        return classifyTrafficSource_(row) === 'FACEBOOK';
      }).map(function (row) {
        return row._row;
      });
      eventSheet.deleteRows(2, totalEvents);
      if (keptRows.length > 0) {
        eventSheet.getRange(2, 1, keptRows.length, tables.Events.headers.length).setValues(keptRows);
      }
      cleared.events = totalEvents - keptRows.length;
      cleared.keptEvents = keptRows.length;
    }
    if (tables.Leads.sheet.getLastRow() > 1) {
      cleared.leads = tables.Leads.sheet.getLastRow() - 1;
      tables.Leads.sheet.deleteRows(2, cleared.leads);
    }
    if (tables.Audit.sheet.getLastRow() > 1) {
      cleared.audit = tables.Audit.sheet.getLastRow() - 1;
      tables.Audit.sheet.deleteRows(2, cleared.audit);
    }
    return { ok: true, cleared: cleared };
  });
}

function deleteTrafficEvents(eventIds) {
  return runApi_(function () {
    var actor = assertOwner_();
    var ids = Array.isArray(eventIds)
      ? eventIds.map(function (id) { return String(id || '').trim(); }).filter(Boolean)
      : [String(eventIds || '').trim()].filter(Boolean);
    if (!ids.length) {
      throw publicError_('ID log tidak valid.');
    }
    return withLock_(function () {
      var tables = getTables_();
      var idSet = {};
      ids.forEach(function (id) { idSet[id] = true; });
      var rowsToDelete = [];
      tables.Events.rows.forEach(function (row) {
        if (idSet[String(row.eventId || '')]) {
          rowsToDelete.push(row._rowNumber);
        }
      });
      if (!rowsToDelete.length) {
        throw publicError_('Log tidak ditemukan atau sudah dihapus.');
      }
      rowsToDelete.sort(function (a, b) { return b - a; });
      rowsToDelete.forEach(function (rowNumber) {
        tables.Events.sheet.deleteRow(rowNumber);
      });
      tables.Leads.rows.forEach(function (lead) {
        if (idSet[String(lead.linkedEventId || '')]) {
          var leadRow = lead._row.slice();
          leadRow[9] = '';
          writeRow_(tables.Leads, lead._rowNumber, leadRow);
        }
      });
      audit_(tables.Audit, actor, 'DELETE_EVENTS', 'EVENT', ids.slice(0, 5).join(','), {
        deletedCount: rowsToDelete.length
      });
      return { ok: true, deletedCount: rowsToDelete.length };
    });
  });
}
