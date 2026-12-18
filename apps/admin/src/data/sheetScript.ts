/**
 * Builds the Google Sheets Apps Script for one lead source, with that source's address and secret filled in, so the
 * dashboard hands each business its own ready-to-paste script (the secret exists in readable form only at creation).
 */
export function sheetScript(sourceName: string, address: string, secret: string): string {
  return `/**
 * Real Estate FMS: sends each new row of this Google Sheet to the FMS as ${sourceName.replace(/[^\w .&-]/g, '')} leads, as soon as it appears.
 * Works with Meta's "Google Sheets" lead integration, Zapier/Make/Pabbly sheets and hand-typed rows.
 *
 * Setup (once, by whoever owns the sheet):
 *  1. In the sheet: Extensions, then Apps Script. Replace everything with this file and save.
 *  2. Choose the function "setup" at the top and press Run. Allow access when Google asks.
 *
 * setup() adds two triggers: "On change" (new rows go within seconds) and every minute (a safety net, for rows another
 * app adds, which Google doesn't always announce). Each sent row gets a note in the "Sent to FMS" column, so it's
 * never sent twice. To resend a row, clear its note. Delete any older sync trigger so rows aren't sent twice.
 *
 * Keep this script private: the secret below lets anyone add leads to this source.
 */
const FMS_ADDRESS = ${JSON.stringify(address)};
const FMS_SECRET = ${JSON.stringify(secret)};
const SHEET_NAME = '';                 // leave blank for the first tab, or type the tab's name
const STATUS_HEADER = 'Sent to FMS';
const HEADERS = {
  name: ['full name', 'fullname', 'name', 'customer name', 'lead name', 'client name'],
  phone: ['phone number', 'phone', 'mobile', 'mobile number', 'contact', 'contact number', 'whatsapp', 'whatsapp number'],
  email: ['email', 'email address', 'e mail'],
  project: ['project', 'project name', 'property'],
  message: ['message', 'notes', 'note', 'remarks', 'comments', 'requirement', 'requirements'],
};

function setup() {
  const ss = SpreadsheetApp.getActiveSpreadsheet();
  ScriptApp.getProjectTriggers().filter((t) => t.getHandlerFunction() === 'sendNewLeads').forEach((t) => ScriptApp.deleteTrigger(t));
  ScriptApp.newTrigger('sendNewLeads').forSpreadsheet(ss).onChange().create();
  ScriptApp.newTrigger('sendNewLeads').timeBased().everyMinutes(1).create();
  sendNewLeads();
}

function sendNewLeads() {
  const lock = LockService.getScriptLock();
  if (!lock.tryLock(20000)) return;  // another run is already sending
  try {
    const ss = SpreadsheetApp.getActiveSpreadsheet();
    const sheet = SHEET_NAME ? ss.getSheetByName(SHEET_NAME) : ss.getSheets()[0];
    const values = sheet.getDataRange().getDisplayValues();
    if (values.length < 2) return;
    const norm = (h) => String(h).toLowerCase().replace(/[_\\-.:]+/g, ' ').replace(/\\s+/g, ' ').trim();
    const header = values[0].map(norm);
    let status = header.indexOf(norm(STATUS_HEADER));
    if (status < 0) { status = header.length; sheet.getRange(1, status + 1).setValue(STATUS_HEADER); }
    const col = (names) => header.findIndex((h) => names.indexOf(h) >= 0);
    const c = { name: col(HEADERS.name), phone: col(HEADERS.phone), email: col(HEADERS.email), project: col(HEADERS.project),
      message: col(HEADERS.message), first: col(['first name', 'firstname']), last: col(['last name', 'lastname', 'surname']) };
    if (c.phone < 0 || (c.name < 0 && c.first < 0)) throw new Error('The first row needs a name column and a phone column.');

    for (let i = 1; i < values.length; i++) {
      const row = values[i];
      if (row[status] || row.every((v) => String(v).trim() === '')) continue;
      const cell = (j) => (j >= 0 && String(row[j]).trim()) || undefined;
      const lead = { name: cell(c.name) || [cell(c.first), cell(c.last)].filter(Boolean).join(' '), phone: cell(c.phone),
        email: cell(c.email), project: cell(c.project), message: cell(c.message) };
      const res = UrlFetchApp.fetch(FMS_ADDRESS, { method: 'post', contentType: 'application/json', muteHttpExceptions: true,
        headers: { Authorization: 'Bearer ' + FMS_SECRET }, payload: JSON.stringify(lead) });
      const code = res.getResponseCode();
      const now = Utilities.formatDate(new Date(), 'Asia/Kolkata', 'dd MMM, HH:mm');
      if (code === 202) sheet.getRange(i + 1, status + 1).setValue('Sent ' + now);
      else if (code === 422) sheet.getRange(i + 1, status + 1).setValue('Skipped ' + now + ': needs a name and a mobile number (with its country code if outside India)');
      else if (code === 401) throw new Error('The FMS refused the secret key. Connect the source again in the FMS and use its new script.');
      else break;  // busy (429) or a hiccup: the rest go on the next run
    }
  } finally {
    lock.releaseLock();
  }
}
`;
}
