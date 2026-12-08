// No account, API, query-string, or third-party caching. Static public text only.
export const CACHE = 'blackbox-public-guide-v1';
export const PUBLIC_GUIDE = '/experience/offline.html';
export function requestKind(request, origin) {
  if (request.method !== 'GET' || request.headers.has('authorization')) return null;
  const url = new URL(request.url);
  if (url.origin !== origin || url.search) return null;
  if (request.mode !== 'navigate') return null;
  if (url.pathname === PUBLIC_GUIDE) return 'guide';
  if (url.pathname === '/' || url.pathname === '/index.html') return 'home';
  return null;
}
export function seasonalChoice(enabled, date = new Date()) {
  return enabled === true && date.getMonth() === 9 ? 'awareness' : 'none';
}
