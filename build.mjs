import { readFile, writeFile, mkdir } from 'node:fs/promises';

const source = new URL('./source/', import.meta.url);
const read = name => readFile(new URL(name, source), 'utf8');
const [html, js, css, local, connectionSource, rules, extendedRules, profileSource] = await Promise.all(
  ['ui/index.html', 'ui/app.js', 'ui/style.css', 'server/server.mjs', 'engine/connections.mjs', 'engine/username-rules.json', 'engine/extended-username-rules.json', 'engine/profile-data.mjs'].map(read),
);
const logoBase64 = (await readFile(new URL('../docs/ghostcheck-logo.png', source))).toString('base64');
const moduleAssets = Object.fromEntries(await Promise.all([
  ['/orbital-sphere.css', 'ui/orbital-sphere.css', 'text/css'],
  ['/orbital-sphere.js', '../docs/orbital-sphere.js', 'text/javascript'],
  ['/investigation.mjs', 'engine/investigation.mjs', 'text/javascript'],
  ['/username-scan.mjs', 'engine/username-scan.mjs', 'text/javascript'],
  ['/inbox', 'ui/inbox.html', 'text/html'],
  ['/inbox.mjs', 'engine/inbox.mjs', 'text/javascript'],
  ['/inbox-page.mjs', 'ui/inbox-page.mjs', 'text/javascript'],
].map(async ([path, file, type]) => [path, [await read(file), type]])));
const checks = local.slice(local.indexOf('const hibp'), local.indexOf('async function checkDomain')).replaceAll(/export (?=(?:async )?function)/g, '');
const connections = connectionSource.replace(/^import[^\n]*\n/gm, '').replaceAll(/export (?=(?:async )?function|const)/g, '');
const profiles = profileSource.replaceAll(/export (?=function|const)/g, '');
const worker = `
${profiles}
${checks}
const rules = ${rules};
const extendedRules = ${extendedRules};
${connections}
const assets = {
  ...${JSON.stringify(moduleAssets)},
  '/': [${JSON.stringify(html)}, 'text/html'],
  '/app.js': [${JSON.stringify(js)}, 'text/javascript'],
  '/style.css': [${JSON.stringify(css)}, 'text/css'],
};
const binaryAssets = {
  '/ghostcheck-logo.png': [${JSON.stringify(logoBase64)}, 'image/png'],
};
const headersFor = type => ({
  'Content-Type': type.startsWith('image/') ? type : type + '; charset=utf-8',
  'Cache-Control': 'no-store',
  'X-Content-Type-Options': 'nosniff',
  'Referrer-Policy': 'no-referrer',
  'Content-Security-Policy': "default-src 'self'; base-uri 'none'; form-action 'self'; frame-ancestors 'self'; " + profileImagePolicy,
});
const json = (data, status = 200) => new Response(JSON.stringify(data), { status, headers: headersFor('application/json') });

async function checkDomain(domain) {
  const timeout = lookupSignal(4500);
  try {
    const url = new URL('https://cloudflare-dns.com/dns-query');
    url.search = new URLSearchParams({ name: domain, type: 'MX' });
    const response = await fetch(url, { headers: { Accept: 'application/dns-json' }, signal: timeout.signal });
    if (!response.ok) throw new Error('DNS unavailable');
    const data = await response.json();
    const records = (data.Answer ?? []).filter(item => item.type === 15).map(item => item.data);
    if (records.length === 1 && records[0] === '0 .') return { domain, status: 'null', hosts: [] };
    const hosts = records.map(record => record.split(' ')[1]).filter(Boolean);
    const status = hosts.length ? 'found' : ({ 0: 'missing', 3: 'unknown-domain' }[data.Status] ?? 'unavailable');
    return { domain, status, hosts };
  } catch {
    return { domain, status: 'unavailable', hosts: [] };
  } finally {
    timeout.clear();
  }
}

export default {
  async fetch(request, env) {
    const url = new URL(request.url);
    const asset = Object.hasOwn(assets, url.pathname) && assets[url.pathname];
    if (request.method === 'GET' && asset) {
      const headers = headersFor(asset[1]);
      if (url.pathname === '/inbox') headers['Content-Security-Policy'] += "; connect-src 'none'; form-action 'none'";
      return new Response(asset[0], { headers });
    }
    const binaryAsset = Object.hasOwn(binaryAssets, url.pathname) && binaryAssets[url.pathname];
    if (request.method === 'GET' && binaryAsset) {
      const bytes = Uint8Array.from(atob(binaryAsset[0]), char => char.charCodeAt(0));
      return new Response(bytes, { headers: headersFor(binaryAsset[1]) });
    }
    const key = env?.HIBP_API_KEY?.trim();
    if (request.method === 'GET' && url.pathname === '/api/settings') {
      return json({ emailApi: Boolean(key), sources: sources.map(source => source.name), usernameScan: usernameScanInfo(), usernameMap: usernameMapSources(), usernameStream: usernameStreamInfo() });
    }
    if (request.method !== 'POST' || url.pathname !== '/api/lookup') return json({ error: 'Page not found.' }, 404);
    if (request.headers.get('Origin') !== url.origin || request.headers.get('Content-Type') !== 'application/json') {
      return json({ error: 'Searches must come from the dashboard.' }, 403);
    }
    let input;
    try {
      const body = await request.text();
      if (body.length > 2048) return json({ error: 'Search is too long.' }, 413);
      input = JSON.parse(body);
    } catch {
      return json({ error: 'Invalid search request.' }, 400);
    }
    const value = typeof input?.value === 'string' ? input.value.trim() : '';
    if (input?.mode === 'username-profile') {
      if (!accountName.test(value) || !['youtube', 'tiktok'].includes(input.checkId)) {
        return json({ error: 'Invalid profile details request.' }, 400);
      }
      return json({ profile: await usernameProfileDetails(input.checkId, value) });
    }
    if (input?.mode === 'username-stream') {
      const stream = usernameOutcomeStream(value, input);
      return stream ? new Response(stream, { headers: headersFor('application/x-ndjson') })
        : json({ error: 'Invalid username scan batch.' }, 400);
    }
    if (input?.mode === 'discord' && discordId.test(value)) {
      return json({ results: [discordProfile(value)] });
    }
    if (input?.mode === 'github-profile' && /^[a-z\\d][a-z\\d-]{0,38}$/i.test(value)) {
      return json({ connections: await githubConnections(value, undefined, env?.FOOTPRINT_GITHUB_TOKEN?.trim()) });
    }
    if (input?.mode === 'social-profile' && ['tiktok', 'instagram'].includes(input.platform) && /^[a-z\\d_.]{1,30}$/i.test(value) && !/^\\.+$/.test(value)) {
      return json({ results: [await socialProfile(input.platform, value)] });
    }
    if (input?.mode === 'username' && accountName.test(value)) {
      return json({ ...await usernameReport(value, checkUsername, env?.FOOTPRINT_GITHUB_TOKEN?.trim()), usernameScan: usernameScanInfo() });
    }
    if (input?.mode === 'username-batch' && accountName.test(value) && Number.isSafeInteger(input.offset) &&
      input.offset >= 0 && input.offset < extendedRules.length && input.offset % usernameBatchSize === 0) {
      return json(await scanUsernameBatch(value, input.offset));
    }
    if (input?.mode === 'breach-domain') {
      const history = await checkWebsiteBreaches(value);
      return history.status === 'invalid'
        ? json({ error: 'Enter a website domain, such as example.com.' }, 400) : json(history);
    }
    if (input?.mode === 'email' && value.length <= 254 && /^[^\\s@]+@[^\\s@]+\\.[^\\s@]+$/.test(value)) {
      const [exposure, dns, connections, githubEmail, githubCommits, publicEmail, registrations] = await Promise.all([
        checkEmail(value, input.breachConsent === true ? key : undefined),
        checkDomain(value.split('@')[1].toLowerCase()),
        input.profileConsent === true ? gravatarConnections(value, undefined, env?.GRAVATAR_API_KEY?.trim()) : { status: 'skipped', links: [] },
        input.githubConsent === true ? githubEmailConnections(value, undefined, env?.FOOTPRINT_GITHUB_TOKEN?.trim()) : { status: 'skipped', links: [] },
        input.githubConsent === true ? githubCommitConnections(value, undefined, env?.FOOTPRINT_GITHUB_TOKEN?.trim()) : { status: 'skipped', links: [] },
        input.publicEmailConsent === true ? publicEmailEvidence(value) : [],
        input.registrationConsent === true ? emailRegistrationChecks(value) : [],
      ]);
      return json({ ...exposure, dns, connections, githubEmail, githubCommits, publicEmail, registrations });
    }
    return json({ error: 'Enter a valid email address or username for the selected search.' }, 400);
  },
};
`;
await mkdir(new URL('dist/server/', import.meta.url), { recursive: true });
await writeFile(new URL('dist/server/index.js', import.meta.url), worker);

