const SHOP = 'https://www.sweetescapememphis.com';
const SIGNUP_PREFIX = 'alert:';
const HISTORY_PREFIX = 'sent:';
const CLOSED_REQUEST_PREFIX = 'request:';
const STOCK_ALERT_OWNER = 'sweetescapememphis@gmail.com';
const DAY = 86400000;
const FIREBASE_PROJECT = 'sweet-escape-accounts';
const FIREBASE_WEB_KEY = 'AIzaSyCMXuKwPc4TyeAwG4rRuwmvDw8A0_Xep5I';

function checkPublishedStock() {
  const catalog = catalog_();
  withLock_((store) => {
    // Read the live stock inside the lock so overlapping checks cannot apply snapshots out of order.
    const stock = publishedStock_();
    const now = Date.now();
    let quota = Math.min(30, MailApp.getRemainingDailyQuota());
    for (const [key, value] of Object.entries(store.getProperties())) {
      if (!key.startsWith(SIGNUP_PREFIX)) continue;
      const signup = JSON.parse(value);
      if (signup.sentAt) continue;
      if (!currentAlert_(signup, now) || !catalog[signup.item]) {
        archiveAccountRequest_(store, signup, 'expired');
        store.deleteProperty(key);
        continue;
      }
      const availability = availability_(stock, signup.item);
      if (signup.waitForOutOfStock && availability === false) {
        signup.waitForOutOfStock = false;
        store.setProperty(key, JSON.stringify(signup));
      }
      if (!signup.confirmed || signup.waitForOutOfStock || availability !== true || quota <= 0) continue;
      if (sendRestock_(store, key, signup, catalog[signup.item])) quota--;
    }
  });
}

function sendRestock_(store, key, signup, name) {
  const receipt = {
    receiptId: Utilities.getUuid(), emailHash: digest_(signup.email),
    item: signup.item, name, sentAt: Date.now(),
  };
  const recurring = signup.recurring === true;
  const receiptKey = HISTORY_PREFIX + receipt.emailHash + ':' + receipt.receiptId;
  if (recurring) {
    // Reserve storage and record this stock cycle before emailing. The next observed
    // out-of-stock period re-arms the alert. A send failure rolls back the reservation.
    store.setProperties({
      [key]: JSON.stringify({ ...signup, waitForOutOfStock: true }),
      [receiptKey]: JSON.stringify({ ...receipt, pending: true }),
    });
  }
  const limit = recurring
    ? `You’ll get another alert when this item goes out of stock and returns.\n\nStop alerts for this item: ${alertLink_(signup)}&action=cancel`
    : 'This was the one-time alert you requested.';
  try {
    MailApp.sendEmail({
      to: signup.email,
      name: 'Sweet Escape Memphis',
      subject: `${name} is back at Sweet Escape`,
      body: `${name} is listed on the live menu at Sweet Escape Memphis.\n\nSee what’s available: ${SHOP}/stock.html#stock-list\nItem details: ${SHOP}/${signup.item}/\n\n${limit}\n\nAvailability can change throughout the day.`,
    });
  } catch {
    if (recurring) {
      store.setProperty(key, JSON.stringify(signup));
      store.deleteProperty(receiptKey);
    }
    console.warn('Restock email failed and will be retried.');
    return false;
  }
  if (recurring) {
    store.setProperty(receiptKey, JSON.stringify(receipt));
  } else {
    const closed = closedAccountRequest_(signup, 'sent');
    store.setProperties({ [key]: JSON.stringify(receipt), ...closed });
  }
  return true;
}

function installStockTrigger() {
  if (!ScriptApp.getProjectTriggers().some((trigger) => trigger.getHandlerFunction() === 'checkPublishedStock')) {
    ScriptApp.newTrigger('checkPublishedStock').timeBased().everyMinutes(5).create();
  }
}

function doGet(event) {
  const { action, token } = event.parameter;
  if (action === 'health') {
    const menu = publishedStock_();
    return ContentService.createTextOutput(JSON.stringify({ ok: true, updatedAt: menu.updatedAt })).setMimeType(ContentService.MimeType.JSON);
  }
  if (!['confirm', 'cancel'].includes(action) || !validToken_(token)) return expired_();
  const signup = findSignup_(PropertiesService.getScriptProperties(), token);
  if (!signup) return expired_();
  const intent = action === 'confirm' ? 'Confirm my alert' : 'Cancel my alert';
  return page_(intent, 'Select the button below to finish.', signup.item,
    `<form method="post" action="${html_(serviceUrl_())}" target="_top"><input type="hidden" name="action" value="${action}"><input type="hidden" name="token" value="${html_(token)}"><button type="submit">${intent}</button></form>`);
}

function doPost(event) {
  const params = event.parameter;
  let result;
  try {
    result = processResponse_(params);
  } catch {
    result = reply_('Please try again', 'We couldn’t finish your request right now.');
  }
  if (params.format === 'json') {
    return ContentService.createTextOutput(JSON.stringify(result)).setMimeType(ContentService.MimeType.JSON);
  }
  const link = result.signIn ? `<p><a href="${SHOP}/account/">Open your account</a></p>` : '';
  return page_(result.title, result.message, result.item, link);
}

function processResponse_(params) {
  const { action, item, website, idToken, token, format, recurring } = params;
  if (action === 'signup') return signUp_(params);
  if (['account-signup', 'account-history', 'account-active-alerts', 'account-cancel', 'owner-alert-requests'].includes(action)) {
    const account = verifiedAccount_(idToken);
    if (!account) return { ...reply_('Sign in again', 'Sign in to your Sweet Escape account and try again.'), signIn: true };
    const { email, name } = account;
    if (action === 'owner-alert-requests') {
      return email === STOCK_ALERT_OWNER
        ? ownerRequests_()
        : { ...reply_('Access restricted', 'Sign in with the Sweet Escape store account.'), forbidden: true };
    }
    if (action === 'account-history') return accountHistory_(email);
    if (action === 'account-active-alerts') return accountActiveAlerts_(email);
    if (action === 'account-cancel') return cancelAccountAlert_(email, item);
    return signUp_({ item, website, email, format, recurring }, { name });
  }
  const expired = reply_('This link has expired', 'Open the catalog to request a new stock alert.');
  if (!['confirm', 'cancel'].includes(action) || !validToken_(token)) return expired;
  return withLock_((store) => {
    const signup = findSignup_(store, token);
    if (!signup) return expired;
    const key = SIGNUP_PREFIX + token.split('.')[0];
    if (action === 'cancel') {
      archiveAccountRequest_(store, signup, 'canceled');
      store.deleteProperty(key);
      return reply_('Alert canceled', 'Your restock alert has been removed.', signup.item, true);
    }
    if (!signup.confirmed) {
      signup.confirmed = true;
      signup.expires = signup.recurring ? null : Date.now() + 365 * DAY;
      store.setProperty(key, JSON.stringify(signup));
    }
    const message = signup.recurring
      ? 'We’ll email you each time this item goes out of stock and comes back. You can stop alerts from any restock email.'
      : 'We’ll email you once this item next appears on the live stock page.';
    return reply_('Your alert is confirmed', message, signup.item, true);
  });
}

function reply_(title, message, item, ok = false) {
  return { title, message, item, ok };
}

function verifiedAccount_(idToken) {
  if (!idToken || idToken.length > 4096 || !/^[\w-]+\.[\w-]+\.[\w-]+$/.test(idToken)) return null;
  let claims;
  try {
    const payload = idToken.split('.')[1];
    const padded = payload.padEnd(Math.ceil(payload.length / 4) * 4, '=');
    claims = JSON.parse(Utilities.newBlob(Utilities.base64DecodeWebSafe(padded)).getDataAsString());
  } catch {
    return null;
  }
  if (claims?.firebase?.sign_in_provider !== 'google.com' || claims.aud !== FIREBASE_PROJECT || claims.iss !== `https://securetoken.google.com/${FIREBASE_PROJECT}` || typeof claims.sub !== 'string' || !claims.sub || !Number.isFinite(claims.exp) || claims.exp <= Date.now() / 1000) return null;
  // These claims only select this project. Identity Platform verifies the token before we trust the account.
  const response = UrlFetchApp.fetch(`https://identitytoolkit.googleapis.com/v1/accounts:lookup?key=${FIREBASE_WEB_KEY}`, {
    method: 'post', contentType: 'application/json', payload: JSON.stringify({ idToken }),
    muteHttpExceptions: true, followRedirects: false,
  });
  if (response.getResponseCode() !== 200) return null;
  const [user] = JSON.parse(response.getContentText()).users || [];
  if (user?.localId !== claims.sub || user.emailVerified !== true || user.disabled || typeof user.email !== 'string') return null;
  const email = user.email.trim().toLowerCase();
  if (!email) return null;
  const name = typeof user.displayName === 'string' ? user.displayName.trim().slice(0, 120) : '';
  return { email, name };
}

function accountRequestRow_(signup, status) {
  if (!signup.accountRequest || !signup.email) return null;
  return {
    customer: signup.accountRequest.name,
    email: signup.email,
    item: signup.item,
    requestedAt: signup.accountRequest.at,
    status,
  };
}

function closedAccountRequest_(signup, status) {
  const row = accountRequestRow_(signup, status);
  return row ? { [CLOSED_REQUEST_PREFIX + digest_(signup.token)]: JSON.stringify(row) } : {};
}

function archiveAccountRequest_(store, signup, status) {
  if (signup.accountRequest) store.setProperties(closedAccountRequest_(signup, status));
}

function ownerRequests_() {
  const now = Date.now();
  const snapshot = PropertiesService.getScriptProperties().getProperties();
  const catalog = catalog_();
  const rows = new Map();
  for (const [key, value] of Object.entries(snapshot)) {
    if (key.startsWith(CLOSED_REQUEST_PREFIX)) {
      rows.set(key, JSON.parse(value));
    } else if (key.startsWith(SIGNUP_PREFIX)) {
      const signup = JSON.parse(value);
      if (!signup.accountRequest) continue;
      const status = !currentAlert_(signup, now) || !catalog[signup.item] ? 'expired' : signup.confirmed ? 'active' : 'pending';
      const requestKey = CLOSED_REQUEST_PREFIX + digest_(signup.token);
      if (!rows.has(requestKey)) rows.set(requestKey, accountRequestRow_(signup, status));
    }
  }
  const requests = Array.from(rows.values(), (row) => ({ ...row, flavor: catalog[row.item] || row.item }));
  requests.sort((first, second) => second.requestedAt - first.requestedAt);
  return { ok: true, requests };
}

function accountHistory_(address) {
  const emailHash = digest_(address);
  const historyPrefix = HISTORY_PREFIX + emailHash + ':';
  const now = Date.now();
  // Read one snapshot so repeated requests can archive old sends without hiding them.
  const properties = PropertiesService.getScriptProperties().getProperties();
  const catalog = catalog_();
  const alerts = new Map();
  for (const [key, value] of Object.entries(properties)) {
    if (!key.startsWith(SIGNUP_PREFIX) && !key.startsWith(historyPrefix)) continue;
    const alert = JSON.parse(value);
    if (alert.sentAt && !alert.pending && alert.emailHash === emailHash) {
      alerts.set(alert.receiptId, {
        item: alert.item, name: alert.name, status: 'sent', date: alert.sentAt,
      });
    } else if (isOpenAlert_(alert, address, now) && catalog[alert.item]) {
      alerts.set(key, {
        item: alert.item, name: catalog[alert.item], status: alert.confirmed ? 'waiting' : 'pending',
        date: alert.created, recurring: alert.recurring === true,
      });
    }
  }
  return { ok: true, alerts: Array.from(alerts.values()).sort((first, second) => second.date - first.date) };
}

function currentAlert_(alert, now) {
  return Boolean(alert && (alert.expires > now || (alert.recurring === true && alert.confirmed === true && alert.expires === null)));
}

function isOpenAlert_(alert, address, now) {
  return alert?.email === address && currentAlert_(alert, now);
}

function validItem_(item) {
  return /^(scoops|yogurt|gelato|specialties)\/[a-z0-9-]{1,80}$/.test(item || '');
}

function accountActiveAlerts_(address) {
  const now = Date.now();
  const items = [];
  const properties = PropertiesService.getScriptProperties().getProperties();
  for (const [key, value] of Object.entries(properties)) {
    if (!key.startsWith(SIGNUP_PREFIX)) continue;
    const alert = JSON.parse(value);
    if (isOpenAlert_(alert, address, now)) items.push(alert.item);
  }
  return { ok: true, items };
}

function cancelAccountAlert_(address, item) {
  if (!validItem_(item)) return reply_('Choose an item', 'Open the item you want to stop tracking.');
  return withLock_((store) => {
    const key = SIGNUP_PREFIX + digest_(`${address}\n${item}`);
    const alert = JSON.parse(store.getProperty(key) || 'null');
    const now = Date.now();
    if (isOpenAlert_(alert, address, now)) {
      archiveAccountRequest_(store, alert, 'canceled');
      store.deleteProperty(key);
    }
    return reply_('Alert canceled', 'You’re no longer waiting for a stock alert for this item.', item, true);
  });
}

function signUp_({ item, email, website, format, recurring: mode }, account) {
  if (!validItem_(item) || website) return reply_('Please try again', 'Open an item on the menu to request an alert.');
  const address = String(email || '').trim().toLowerCase();
  if (address.length > 254 || !/^[a-z0-9.!#$%&'*+\/=?^_`{|}~-]+@[a-z0-9](?:[a-z0-9.-]*[a-z0-9])?\.[a-z]{2,63}$/.test(address)) {
    return reply_('Check your email address', 'Go back to the item and enter a valid email address.', item);
  }
  const name = catalog_()[item];
  if (!name) return reply_('Item unavailable', 'Choose an item from the current catalog.');
  const stock = publishedStock_();
  const key = digest_(`${address}\n${item}`);
  const recurring = mode === '1';
  const websiteLink = format === 'json' || recurring;
  return withLock_((store) => {
    const now = Date.now();
    const storageKey = SIGNUP_PREFIX + key;
    const previous = JSON.parse(store.getProperty(storageKey) || 'null');
    const current = currentAlert_(previous, now);
    const title = 'Check your inbox';
    const copy = 'If this alert isn’t already confirmed, look for an email from Sweet Escape and open the confirmation link.';
    if (current && (previous.confirmed ||
        (now - previous.created < 15 * 60000 && (!websiteLink || previous.websiteLink) && (!recurring || previous.recurring)))) {
      if (account && !previous.accountRequest) {
        previous.accountRequest = { name: account.name, at: now };
        store.setProperty(storageKey, JSON.stringify(previous));
      }
      return reply_(title, copy, item, true);
    }
    // Bound anonymous confirmation mail so restock alerts retain sending capacity.
    const limit = JSON.parse(store.getProperty('signupQuota') || 'null');
    const window = limit?.until > now ? limit : { until: now + DAY, count: 0 };
    if (window.count >= 40 || MailApp.getRemainingDailyQuota() <= 20) {
      return reply_('Please try again later', 'Restock signups have reached today’s email limit.', item);
    }
    const token = `${key}.${Utilities.getUuid()}${Utilities.getUuid()}`;
    const signup = {
      item, email: address, token, created: now, expires: now + 2 * DAY,
      confirmed: false, waitForOutOfStock: availability_(stock, item) === true, websiteLink, recurring,
    };
    if (current && previous.accountRequest) signup.accountRequest = previous.accountRequest;
    else if (account) signup.accountRequest = { name: account.name, at: now };
    const link = alertLink_(signup);
    const requested = recurring
      ? `You requested an email each time ${name} goes out of stock and comes back at Sweet Escape Memphis.`
      : `You requested a one-time email when ${name} is next in stock at Sweet Escape Memphis.`;
    // Persist before sending so a confirmation link always has a record.
    if (previous?.sentAt) {
      const historyKey = HISTORY_PREFIX + previous.emailHash + ':' + previous.receiptId;
      store.setProperty(historyKey, JSON.stringify(previous));
    } else if (previous && !current) {
      archiveAccountRequest_(store, previous, 'expired');
    }
    window.count++;
    store.setProperties({ [storageKey]: JSON.stringify(signup), signupQuota: JSON.stringify(window) });
    try {
      MailApp.sendEmail({
        to: address,
        name: 'Sweet Escape Memphis',
        subject: `Confirm your Sweet Escape alert for ${name}`,
        body: `${requested}\n\nConfirm your alert within two days: ${link}&action=confirm\n\nCancel this request: ${link}&action=cancel\n\nIf you didn’t request this alert, you can ignore this email.`,
      });
    } catch (error) {
      if (previous) store.setProperty(storageKey, JSON.stringify(previous));
      else store.deleteProperty(storageKey);
      throw error;
    }
    return reply_(title, copy, item, true);
  });
}

function catalog_() {
  const cache = CacheService.getScriptCache();
  const cached = cache.get('restockCatalog');
  if (cached) return JSON.parse(cached);
  const catalog = fetchJson_('/data/restock-items.json');
  cache.put('restockCatalog', JSON.stringify(catalog), 300);
  return catalog;
}

function publishedStock_() {
  const stock = fetchJson_(`/data/stock.json?restock=${Date.now()}`);
  if (!Number.isFinite(Date.parse(stock?.updatedAt)) || ['scoops', 'yogurt', 'gelato', 'specialties'].some((group) => {
    const items = stock[group];
    return (group !== 'specialties' || items !== undefined) && items !== '*' && (!Array.isArray(items) || items.some((id) => typeof id !== 'string'));
  })) throw new Error('Invalid published stock');
  return stock;
}

function fetchJson_(path) {
  const response = UrlFetchApp.fetch(SHOP + path);
  return JSON.parse(response.getContentText());
}

function availability_(stock, item) {
  const [group, id] = item.split('/');
  const available = stock[group];
  return available === undefined ? null : available === '*' || available.includes(id);
}

function withLock_(callback) {
  const lock = LockService.getScriptLock();
  lock.waitLock(15000);
  try {
    return callback(PropertiesService.getScriptProperties());
  } finally {
    lock.releaseLock();
  }
}

function digest_(value) {
  return Utilities.base64EncodeWebSafe(Utilities.computeDigest(Utilities.DigestAlgorithm.SHA_256, value)).replace(/=+$/, '');
}

function validToken_(token) {
  return /^[a-zA-Z0-9_-]{43}\.[0-9a-f-]{72}$/.test(token || '');
}

function findSignup_(store, token) {
  const signup = JSON.parse(store.getProperty(SIGNUP_PREFIX + token.split('.')[0]) || 'null');
  return signup?.token === token && currentAlert_(signup, Date.now()) ? signup : null;
}

function alertLink_(signup) {
  const token = encodeURIComponent(signup.token);
  return signup.websiteLink
    ? `${SHOP}/stock-alert/#token=${token}`
    : `${serviceUrl_()}?token=${token}`;
}

function serviceUrl_() {
  return ScriptApp.getService().getUrl();
}

function expired_() {
  return page_('This link has expired', 'Open the catalog to request a new stock alert.');
}

function page_(title, message, item, form = '') {
  const returnUrl = item ? `${SHOP}/${item}/` : `${SHOP}/stock.html`;
  return HtmlService.createHtmlOutput(`<html lang="en"><head><base target="_top"><style>body{font:1rem/1.5 system-ui,sans-serif;color:#341b31;background:#fffaf6;margin:0;padding:2rem 1rem}main{box-sizing:border-box;max-width:32rem;margin:8vh auto;padding:clamp(1.25rem,5vw,2.5rem);background:#fff;border:1px solid #ead6e0;border-radius:1.25rem}h1{line-height:1.1;margin:.5rem 0 1rem}a{color:#77254c}button{padding:.65rem 1rem;font:inherit;font-weight:700;color:#fff;background:#77254c;border:0;border-radius:.5rem;cursor:pointer}</style></head><body><main><strong>Sweet Escape Memphis</strong><h1>${html_(title)}</h1><p>${html_(message)}</p>${form}<p><a href="${html_(returnUrl)}">Back to Sweet Escape</a></p></main></body></html>`)
    .setTitle(`${title} | Sweet Escape`).addMetaTag('viewport', 'width=device-width, initial-scale=1');
}

function html_(text) {
  return String(text).replace(/[&<>"']/g, (char) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[char]));
}
