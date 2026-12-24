// -----------------------------------------------------------------------------
// Integration configuration: defaults (they mirror the `default` values of the
// manifest `config_schema`, see test/manifest.test.js) and normalization, so
// the rest of the code never deals with strings, blanks or `undefined`.
// -----------------------------------------------------------------------------

export const LANGUAGES = ['en', 'fr', 'de', 'es'];

// The port CNCjs listens on out of the box (`cncjs --port`).
export const DEFAULT_PORT = 8000;

export const DEFAULT_CONFIG = {
  url: '',
  username: '',
  password: '',
  allow_control: false,
  language: 'fr',
};

/**
 * What the user typed -> base URL of CNCjs:
 * - `192.0.2.20` or `cnc.local` (no scheme, no port): port 8000;
 * - `192.0.2.20:8080`: that port;
 * - `http://192.0.2.20/cncjs` or `https://cnc.example`: exactly that address
 *   (a reverse proxy, or CNCjs started with `--mount`... on a sub-path).
 * Returns null when it is not usable.
 * @param {unknown} raw
 * @returns {string | null}
 */
export function normalizeUrl(raw) {
  if (typeof raw !== 'string') {
    return null;
  }
  const value = raw.trim();
  if (value === '') {
    return null;
  }
  const hasScheme = /^[a-z][a-z0-9+.-]*:\/\//i.test(value);
  let url;
  try {
    url = new URL(hasScheme ? value : `http://${value}`);
  } catch {
    return null;
  }
  if (!['http:', 'https:'].includes(url.protocol) || url.hostname === '') {
    return null;
  }
  if (url.username || url.password || url.search || url.hash) {
    // Credentials in the URL would end up in logs and error messages.
    return null;
  }
  if (!hasScheme && url.port === '') {
    url.port = String(DEFAULT_PORT);
  }
  const path = url.pathname.replace(/\/+$/, '');
  return `${url.protocol}//${url.host}${path}`;
}

const string = (value) => (typeof value === 'string' ? value.trim() : '');

/** Gladys stores booleans as booleans, older forms as strings. */
const boolean = (value) => value === true || value === 'true' || value === 1 || value === '1';

/**
 * @param {Record<string, unknown>} raw the configuration returned by the SDK
 */
export function normalizeConfig(raw = {}) {
  const source = raw && typeof raw === 'object' ? raw : {};
  const typed = string(source.url);
  const url = normalizeUrl(typed);
  return {
    url,
    invalidUrl: typed !== '' && url === null,
    username: string(source.username),
    // A password may start or end with a space: kept as typed.
    password: typeof source.password === 'string' ? source.password : '',
    allowControl: boolean(source.allow_control),
    language: LANGUAGES.includes(source.language) ? source.language : DEFAULT_CONFIG.language,
  };
}
