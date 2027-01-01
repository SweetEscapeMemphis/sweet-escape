// Standalone Sweet Escape web app. No Clover credentials or access to stock alerts.
const STORE = 'sweetescapememphis@gmail.com';
const PROJECT = 'sweet-escape-accounts';
const WEB_KEY = 'AIzaSyCMXuKwPc4TyeAwG4rRuwmvDw8A0_Xep5I';

function locked_(fn) {
  const lock = LockService.getScriptLock();
  lock.waitLock(10000);
  try {
    return fn(PropertiesService.getScriptProperties());
  } finally {
    lock.releaseLock();
  }
}

// Run from the private editor before launch. Re-running preserves all records.
function initializePasses() {
  locked_(store => {
    if (!store.getProperty('campaign')) {
      if (store.getKeys().length) throw Error('Restore the original campaign first');
      store.setProperty('campaign', JSON.stringify({
        start: Date.now(), key: Utilities.getUuid() + Utilities.getUuid()
      }));
    }
  });
  const data = new Map();
  const memory = {
    getProperty: name => data.get(name) ?? null,
    setProperty: (name, value) => data.set(name, value)
  };
  const start = Date.now() - 1000;
  memory.setProperty('campaign', JSON.stringify({ start, key: Utilities.getUuid() }));
  const shopper = { identity: 'sample', created: start, staff: false };
  const staff = { staff: true };
  const { code } = pass_(memory, shopper, 'mine');
  if (!code || pass_(memory, shopper, 'mine').code !== code ||
      pass_(memory, shopper, 'redeem', code).state !== 'forbidden' ||
      pass_(memory, staff, 'check', code).state !== 'ready' ||
      pass_(memory, staff, 'redeem', code).state !== 'redeemed' ||
      pass_(memory, staff, 'redeem', code).state !== 'used' ||
      pass_(memory, shopper, 'mine').state !== 'used') throw Error('Pass check failed');
  console.log('Ready. Sample pass issued, verified and redeemed once in memory.');
}

function account_(token) {
  if (!token || token.length > 4096 || !/^[\w-]+\.[\w-]+\.[\w-]+$/.test(token)) return null;
  const part = token.split('.')[1];
  const bytes = Utilities.base64DecodeWebSafe(part.padEnd(Math.ceil(part.length / 4) * 4, '='));
  const claims = JSON.parse(Utilities.newBlob(bytes).getDataAsString());
  if (claims.aud !== PROJECT || claims.iss !== 'https://securetoken.google.com/' + PROJECT ||
      claims.firebase?.sign_in_provider !== 'google.com' || !claims.sub ||
      !Number.isFinite(claims.exp) || claims.exp <= Date.now() / 1000) return null;

  // Check the signed token with Identity Platform before using any claims.
  const response = UrlFetchApp.fetch('https://identitytoolkit.googleapis.com/v1/accounts:lookup?key=' + WEB_KEY, {
    method: 'post', contentType: 'application/json', payload: JSON.stringify({ idToken: token }),
    followRedirects: false, muteHttpExceptions: true
  });
  if (response.getResponseCode() !== 200) return null;
  const [user] = JSON.parse(response.getContentText()).users || [];
  if (!user || user.localId !== claims.sub || user.disabled || user.emailVerified !== true ||
      !user.email || !claims.email_verified || claims.email !== user.email) return null;
  const identity = claims.firebase.identities?.['google.com']?.[0];
  const google = user.providerUserInfo?.find(item => item.providerId === 'google.com');
  if (!identity || google?.rawId !== identity) return null;
  const staff = user.email.toLowerCase() === STORE && google.email?.toLowerCase() === STORE;
  return { staff, identity, created: Number(user.createdAt) };
}

function pass_(store, account, action, input) {
  if (!account.staff && action !== 'mine') return { state: 'forbidden' };
  if (account.staff && action === 'mine') return { state: 'staff' };
  if (action === 'mine') {
    const { start, key } = JSON.parse(store.getProperty('campaign'));
    if (!Number.isSafeInteger(start) || !key || !Number.isSafeInteger(account.created) ||
        account.created > Date.now()) throw Error('Unavailable');
    if (account.created < start) return { state: 'ineligible' };
    // Derive a stable code from the verified provider ID. Never persist contact details.
    const digest = Utilities.computeHmacSha256Signature(account.identity, key)
      .map(b => (b & 255).toString(16).padStart(2, '0')).join('').toUpperCase();
    const tag = digest.slice(-16);
    for (let offset = 0; offset <= 30; offset += 10) {
      const code = digest.slice(offset, offset + 10);
      const name = 'pass:' + code;
      let record = store.getProperty(name);
      if (record === null) {
        if (store.getProperty('paused') === 'yes') return { state: 'paused' };
        record = tag + '.' + account.created + '.0';
        store.setProperty(name, record);
      }
      if (record.split('.')[0] !== tag) continue;
      const status = inspect_(record);
      return status.state === 'ready' ? { state: 'ready', code } : status;
    }
    throw Error('Unavailable');
  }
  if (!['check', 'redeem'].includes(action) || !/^[A-F0-9]{10}$/.test(input)) return { state: 'invalid' };
  const name = 'pass:' + input;
  const record = store.getProperty(name);
  if (record === null) return { state: 'invalid' };
  const status = inspect_(record);
  if (status.state !== 'ready' || action === 'check') return status;
  const used = Date.now();
  store.setProperty(name, record.slice(0, -1) + used);
  return { state: 'redeemed', used };
}

function inspect_(record) {
  if (!/^[A-F0-9]{16}\.\d{13}\.(0|\d{13})$/.test(record)) throw Error('Invalid record');
  const [, issued, used] = record.split('.');
  return used === '0' ? { state: 'ready', issued: Number(issued) } : { state: 'used', used: Number(used) };
}

function doPost(e) {
  let result = { state: 'unavailable' };
  try {
    // Accept credentials only in the POST body.
    if (!e.queryString && e.postData?.length <= 6000 &&
        ['mine', 'check', 'redeem'].includes(e.parameter.action)) {
      const { action, idToken, code } = e.parameter;
      const account = account_(idToken);
      result = account ? locked_(store => pass_(store, account, action, code)) : { state: 'signin' };
    }
  } catch {
    // Return no token, account data, or internal error information.
  }
  return ContentService.createTextOutput(JSON.stringify(result)).setMimeType(ContentService.MimeType.JSON);
}
