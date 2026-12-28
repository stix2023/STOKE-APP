// Stoke's helper. It runs in YOUR Google account and only does three things:
//   1. keeps your flashcards and backups in a Drive folder called "Stoke",
//   2. passes changes between your devices,
//   3. emails study reminders to your own address, and to nobody else.
// Lost your connection code? Choose "resetAccess" above, press Run, then connect again.

var P = PropertiesService.getScriptProperties();
var KEEP_BACKUPS = 14;

function doGet() {
  var url = ScriptApp.getService().getUrl();
  if (!P.getProperty('secret') && Number(P.getProperty('intro') || 0) < 3) {
    P.setProperty('intro', String(Number(P.getProperty('intro') || 0) + 1));
    mail_('Connect Stoke to Google', 'Copy this address and paste it into Stoke, under Settings, Google Drive, sync and email. Don’t share it.', url);
    return page_('Almost done. The address you need has been emailed to you. Paste it into Stoke.');
  }
  return page_('Stoke’s Google helper is running.');
}
function page_(text) { return HtmlService.createHtmlOutput('<p style="font:18px sans-serif;padding:24px">' + text + '</p>'); }

function doPost(e) {
  var out; var lock = LockService.getScriptLock();
  try {
    var q = JSON.parse(e.postData.contents);
    if (!lock.tryLock(30000)) throw new Error('Google is busy. Try again in a minute.');
    var secret = P.getProperty('secret');
    if (!secret && q.action === 'hello' && String(q.secret || '').length >= 32) { P.setProperty('secret', q.secret); secret = q.secret; }
    if (!secret || q.secret !== secret) out = { error: 'denied' };
    else if (!ACTIONS.hasOwnProperty(q.action)) out = { error: 'Update the script in Google to use this' };
    else out = ACTIONS[q.action](q);
  } catch (x) { out = { error: String(x && x.message || x) }; }
  finally { try { lock.releaseLock(); } catch (x) {} }
  return ContentService.createTextOutput(JSON.stringify(out)).setMimeType(ContentService.MimeType.JSON);
}
/** Run this by hand if you lose access or think someone else has your code. Your cards are kept. */
function resetAccess() { P.deleteProperty('secret'); P.deleteProperty('intro'); }

var ACTIONS = {
  hello: function () { root_(); trigger_(); return state_({ email: me_(), version: 1 }); },
  status: function () { return state_({}); },
  pull: function () {
    var m = JSON.parse(P.getProperty('snap') || 'null'); if (!m) return state_({ data: null }); var data = '';
    for (var i = 0; i < m.parts; i++) data += text_('data-' + m.slot + '-' + i);
    return state_({ data: data, hash: m.hash });
  },
  // The new copy is written beside the old one and only then switched to, so a failure halfway loses nothing.
  push: function (q) {
    var s = state_({}); if (q.base !== s.rev) { s.conflict = true; return s; }
    var old = JSON.parse(P.getProperty('snap') || 'null'); var slot = old && old.slot === 'a' ? 'b' : 'a'; var size = 8000000; var parts = Math.max(1, Math.ceil(q.data.length / size));
    for (var i = 0; i < parts; i++) write_('data-' + slot + '-' + i, q.data.substr(i * size, size));
    P.setProperties({ snap: JSON.stringify({ slot: slot, parts: parts, hash: q.hash }), rev: String(s.rev + 1), epoch: q.epoch, schema: String(q.schema) });
    if (q.reminders) ACTIONS.reminders(q);
    return state_({});
  },
  reminders: function (q) { write_('reminders', JSON.stringify(q.reminders)); trigger_(); return state_({}); },
  mediaList: function () { var out = []; var it = sub_('Media').getFiles(); while (it.hasNext()) out.push(it.next().getName()); return { names: out }; },
  mediaPut: function (q) { var f = sub_('Media'); q.files.forEach(function (x) { if (!f.getFilesByName(x.name).hasNext()) f.createFile(blob_(x)); }); return { ok: true }; },
  mediaGet: function (q) {
    var f = sub_('Media'); var out = []; var total = 0;
    q.names.some(function (n) { var it = f.getFilesByName(n); if (it.hasNext()) { var b = it.next().getBlob().getBytes(); total += b.length; out.push({ name: n, data: Utilities.base64Encode(b) }); } return total > 8000000; });
    return { files: out };
  },
  backup: function (q) {
    var f = sub_('Backups'); var same = f.getFilesByName(q.name); while (same.hasNext()) same.next().setTrashed(true); f.createFile(blob_(q));
    backups_().slice(KEEP_BACKUPS).forEach(function (b) { DriveApp.getFileById(b.id).setTrashed(true); }); return { ok: true };
  },
  backups: function () { return { backups: backups_() }; },
  backupGet: function (q) { var hit = backups_().filter(function (b) { return b.id === q.id; })[0]; if (!hit) throw new Error('That backup is no longer in your Drive'); return { data: Utilities.base64Encode(DriveApp.getFileById(q.id).getBlob().getBytes()) }; },
  testEmail: function (q) { mail_(q.title, q.body, q.link); return { email: me_() }; }
};

/** Runs every 15 minutes. Sends whatever has come due, once. */
function sendReminders() {
  var list; try { list = JSON.parse(text_('reminders') || '{}'); } catch (x) { return; }
  var now = Date.now(); var sent = JSON.parse(P.getProperty('sent') || '[]');
  var due = (list.items || []).filter(function (r) { return r.at <= now && r.at > now - 3 * 3600000 && sent.indexOf(r.key) < 0; }).sort(function (a, b) { return b.at - a.at; });
  if (!due.length) return;
  P.setProperty('sent', JSON.stringify(sent.concat(due.map(function (r) { return r.key; })).slice(-60)));
  mail_(due[0].title, due[0].body, list.link); // only the latest, never a pile
}

function mail_(title, body, link) {
  var esc = function (s) { return String(s).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;'); };
  var button = link ? '<p style="margin:26px 0 0"><a href="' + esc(link) + '" style="background:#1f3a6e;color:#fff;text-decoration:none;font-weight:bold;padding:13px 26px;border-radius:99px;display:inline-block">Open Stoke</a></p>' : '';
  MailApp.sendEmail({ to: me_(), name: 'Cinder from Stoke', subject: title, body: body + (link ? '\n\n' + link : ''),
    htmlBody: '<div style="background:#ffece0;padding:36px 18px;font-family:Helvetica,Arial,sans-serif;color:#16213a;text-align:center"><div style="max-width:440px;margin:auto;background:#fff;border-radius:24px;padding:34px 28px"><div style="font-size:54px;line-height:1">&#128293;</div><h1 style="font-size:24px;line-height:1.25;margin:16px 0 10px">' + esc(title) + '</h1><p style="font-size:17px;line-height:1.5;margin:0">' + esc(body) + '</p>' + button + '</div><p style="font-size:13px;color:#5b4a42;margin:18px 0 0">You can turn these emails off in Stoke, under Settings.</p></div>' });
}
function me_() { return Session.getEffectiveUser().getEmail(); }
function state_(o) { o.rev = Number(P.getProperty('rev') || 0); o.epoch = P.getProperty('epoch'); o.schema = Number(P.getProperty('schema') || 1); return o; }
function trigger_() { var has = ScriptApp.getProjectTriggers().some(function (t) { return t.getHandlerFunction() === 'sendReminders'; }); if (!has) ScriptApp.newTrigger('sendReminders').timeBased().everyMinutes(15).create(); }
function blob_(x) { return Utilities.newBlob(Utilities.base64Decode(x.data), 'application/octet-stream', x.name); }

function folder_(key, make) {
  var id = P.getProperty(key); if (id) { try { var f = DriveApp.getFolderById(id); if (!f.isTrashed()) return f; } catch (x) {} }
  var n = make(); P.setProperty(key, n.getId()); return n;
}
function root_() { return folder_('folder', function () { return DriveApp.createFolder('Stoke'); }); }
function sub_(name) { return folder_('folder ' + name, function () { return root_().createFolder(name); }); }
function file_(name) { var it = sub_('Sync data (do not edit)').getFilesByName(name); return it.hasNext() ? it.next() : null; }
function text_(name) { var f = file_(name); return f ? f.getBlob().getDataAsString() : ''; }
function write_(name, text) { var f = file_(name); if (f) f.setContent(text); else sub_('Sync data (do not edit)').createFile(name, text, 'text/plain'); }
function backups_() { var out = []; var it = sub_('Backups').getFiles(); while (it.hasNext()) { var f = it.next(); out.push({ id: f.getId(), name: f.getName(), size: f.getSize(), at: f.getDateCreated().getTime() }); } return out.sort(function (a, b) { return b.at - a.at; }); }
