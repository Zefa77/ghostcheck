import { normalizeProfile, profileImagePolicy } from '../engine/profile-data.mjs';
import { createServer } from 'node:http';
import { readFile } from 'node:fs/promises';
import { resolveMx } from 'node:dns/promises';
import { pathToFileURL } from 'node:url';
import { checkPublicPage, emailRegistrationChecks, githubCommitConnections, githubConnections, githubEmailConnections, gravatarConnections, publicEmailEvidence, scanUsernameBatch, socialProfile, usernamePageChecks, usernamePageSources, usernameReport, usernameScanInfo, usernameBatchSize, usernameProfileDetails } from '../engine/connections.mjs';

const origin = 'http://127.0.0.1:4177';
const hibp = 'https://haveibeenpwned.com';
const headers = { Accept: 'application/json', 'User-Agent': 'Ghostcheck-Local/1.0' };
const accountName = /^[a-z\d][a-z\d_.-]{0,62}$/i;
const discordId = /^\d{17,20}$/;

const sources = [
  { name: 'GitHub', api: u => `https://api.github.com/users/${u}`, link: u => `https://github.com/${u}`, handle: data => data?.login },
  { name: 'GitLab', api: u => `https://gitlab.com/api/v4/users?username=${u}`, link: u => `https://gitlab.com/${u}`, handle: data => data?.[0]?.username, empty: data => Array.isArray(data) && !data.length },
  { name: 'DEV Community', api: u => `https://dev.to/api/users/by_username?url=${u}`, link: u => `https://dev.to/${u}`, handle: data => data?.username },
  { name: 'Hacker News', api: u => `https://hacker-news.firebaseio.com/v0/user/${u}.json`, link: u => `https://news.ycombinator.com/user?id=${u}`, handle: data => data?.id, empty: data => data === null, caseSensitive: true },
  { name: 'Roblox', api: () => 'https://users.roblox.com/v1/usernames/users',
    options: username => ({ method: 'POST', headers: { ...headers, 'Content-Type': 'application/json' }, body: JSON.stringify({ usernames: [username], excludeBannedUsers: false }) }),
    link: (u, data) => Number.isSafeInteger(data?.data?.[0]?.id) ? `https://www.roblox.com/users/${data.data[0].id}/profile` : `https://www.roblox.com/search/users?keyword=${u}`,
    handle: data => data?.data?.[0]?.name, empty: data => Array.isArray(data?.data) && !data.data.length },
  { name: 'Bluesky', api: u => `https://public.api.bsky.app/xrpc/app.bsky.actor.getProfile?actor=${u}`,
    lookup: username => username.includes('.') ? username.toLowerCase() : `${username.toLowerCase()}.bsky.social`,
    link: u => `https://bsky.app/profile/${u}`, handle: data => data?.handle,
    missingResponse: (response, data) => response.status === 400 && data?.error === 'ProfileNotFound' },
  { name: 'Codeberg', api: u => `https://codeberg.org/api/v1/users/${u}`, link: u => `https://codeberg.org/${u}`, handle: data => data?.login },
  { name: 'Docker Hub', api: u => `https://hub.docker.com/v2/users/${u}/`, link: u => `https://hub.docker.com/u/${u}`, handle: data => data?.username },
  { name: 'Keybase', api: u => `https://keybase.io/_/api/1.0/user/lookup.json?username=${u}`, link: u => `https://keybase.io/${u}`,
    handle: data => data?.them?.[0]?.basics?.username, empty: data => data?.status?.code === 0 && Array.isArray(data?.them) && !data.them.length },
  { name: 'Chess.com', api: u => `https://api.chess.com/pub/player/${u.toLowerCase()}`, link: u => `https://www.chess.com/member/${u}`, handle: data => data?.username },
  { name: 'Lichess', api: u => `https://lichess.org/api/user/${u}`, link: u => `https://lichess.org/@/${u}`, handle: data => data?.username },
];

const profileLinks = [
  ['YouTube', u => `https://www.youtube.com/@${u}`],
  ['TikTok', u => `https://www.tiktok.com/@${u}`],
  ['Instagram', u => `https://www.instagram.com/${u}/`],
  ['Twitch', u => `https://www.twitch.tv/${u}`],
  ['Reddit', u => `https://www.reddit.com/user/${u}/`],
  ['Steam', u => `https://steamcommunity.com/id/${u}/`],
  ['X', u => `https://x.com/${u}`],
  ['Telegram', u => `https://t.me/${u}`],
  ['Snapchat', u => `https://www.snapchat.com/add/${u}`],
];

function discordProfile(id) {
  return { source: 'Discord', status: 'manual', url: `https://discord.com/users/${id}`, detail: 'Open this user ID in Discord. Access can depend on your Discord account.' };
}

function lookupSignal(milliseconds) {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), milliseconds);
  return { signal: controller.signal, clear: () => clearTimeout(timer) };
}

function usernameCategory(name, fallback = 'misc') {
  const categories = {
    coding: ['GitHub', 'GitLab', 'Codeberg', 'Docker Hub', 'DEV Community', 'Replit', 'Codecademy', 'Gitea', 'HuggingFace', 'Kaggle', 'pypi', 'RubyGems.org', 'Scratch'],
    gaming: ['Roblox', 'Chess.com', 'Lichess', 'Steam'],
    social: ['Bluesky', 'Instagram', 'Reddit', 'X', 'Telegram', 'Snapchat', 'Fandom'],
    video: ['YouTube', 'TikTok', 'Twitch', 'Vimeo', 'Letterboxd', 'trakt'],
    music: ['Bandcamp', 'SoundCloud', 'Last.fm', 'Mixcloud'],
    art: ['ArtStation', 'Behance', 'DeviantArt', 'Flickr'],
    tech: ['Hacker News', 'Keybase'],
    blog: ['Substack'],
  };
  return Object.keys(categories).find(category => categories[category].includes(name)) ?? fallback;
}

export function usernameMapSources() {
  const pages = usernamePageSources();
  const direct = sources.map(({ name }) => ({ name, category: usernameCategory(name) }));
  return {
    primary: [...direct, ...pages.primary.map(({ name, category }) => ({ name, category: usernameCategory(name, category) }))],
    extended: pages.extended,
  };
}

function breachSummary(breach) {
  return {
    title: breach.Title || breach.Name,
    date: breach.BreachDate,
    categories: Array.isArray(breach.DataClasses) ? breach.DataClasses : [],
    url: `${hibp}/Breach/${encodeURIComponent(breach.Name)}`,
  };
}

export async function checkWebsiteBreaches(value, request = (...args) => globalThis.fetch(...args)) {
  const domain = value.toLowerCase();
  if (domain.length > 253 || !/^(?:[a-z\d](?:[a-z\d-]{0,61}[a-z\d])?\.)+[a-z](?:[a-z\d-]{0,61}[a-z\d])?$/i.test(domain)) {
    return { status: 'invalid', results: [] };
  }
  const url = new URL('/api/v3/breaches', hibp);
  url.searchParams.set('Domain', domain);
  const timeout = lookupSignal(8000);
  try {
    const response = await request(url, { headers, redirect: 'error', signal: timeout.signal });
    if (response.status === 429) return { status: 'limited', results: [] };
    if (!response.ok) return { status: 'unavailable', results: [] };
    const data = await response.json();
    if (!Array.isArray(data)) return { status: 'unavailable', results: [] };
    return {
      status: 'checked',
      results: data.filter(breach => breach?.Domain?.toLowerCase() === domain &&
        typeof breach.Name === 'string' && breach.Name && !breach.IsSpamList && !breach.IsFabricated)
        .map(breachSummary),
    };
  } catch {
    return { status: 'unavailable', results: [] };
  } finally {
    timeout.clear();
  }
}

async function checkUsernameSource(source, username, request, timeoutMs = 6500) {
  const target = source.lookup?.(username) ?? username;
  const query = encodeURIComponent(target);
  const row = { source: source.name, url: source.link(query), checkedAt: new Date().toISOString() };
  const timeout = lookupSignal(timeoutMs);
  try {
    const response = await request(source.api(query), { headers, ...source.options?.(username), redirect: 'manual', signal: timeout.signal });
    if (response.status === 404) return { ...row, status: 'missing' };
    if (source.missingResponse && response.status === 400 && source.missingResponse(response, await response.json())) {
      return { ...row, status: 'missing' };
    }
    if (!response.ok) return { ...row, status: 'unavailable', detail: response.status === 429
      ? 'Platform rate-limited the check.' : `Platform returned HTTP ${response.status}.` };
    const data = await response.json();
    if (source.empty?.(data)) return { ...row, status: 'missing' };
    const handle = source.handle(data);
    const matches = typeof handle === 'string' && (source.caseSensitive
      ? handle === target : handle.toLowerCase() === target.toLowerCase());
    if (!matches) return { ...row, status: 'unavailable', detail: 'Public API did not return the exact requested handle.' };
    const result = { ...row, url: source.link(query, data), status: 'found', detail: `Public API returned @${handle}.` };
    result.profile = { handle };
    if (source.name === 'GitHub') {
      result.evidence = source.api(query);
      result.profile = normalizeProfile({
        handle, name: data.name, avatar: data.avatar_url, userId: data.id, joined: data.created_at,
        stats: { followers: data.followers, following: data.following, repositories: data.public_repos, gists: data.public_gists },
      });
    } else if (source.name === 'GitLab') {
      result.profile = normalizeProfile({ handle, avatar: data[0].avatar_url });
    } else if (source.name === 'Bluesky') {
      result.evidence = source.api(query);
      result.profile = normalizeProfile({
        handle, name: data.displayName, avatar: data.avatar, banner: data.banner, userId: data.did, joined: data.createdAt,
        stats: { followers: data.followersCount, following: data.followsCount, posts: data.postsCount },
      });
    }
    return result;
  } catch {
    return { ...row, status: 'unavailable', detail: timeout.signal.aborted ? 'Platform check timed out.' : 'Could not connect to the platform or read its response.' };
  } finally {
    timeout.clear();
  }
}

export async function checkUsername(username, request = (...args) => globalThis.fetch(...args)) {
  const encoded = encodeURIComponent(username);
  const results = await Promise.all(sources.map(source => checkUsernameSource(source, username, request)));
  return [
    ...results,
    ...profileLinks.map(([source, link]) => ({ source, status: 'manual', url: link(encoded) })),
    { source: 'Discord', status: 'manual', url: 'https://discord.com/channels/@me', detail: 'Use Friends → Add Friend with the exact username, or paste a numeric Discord User ID into Ghostcheck.' },
  ];
}

export async function checkEmail(email, key, request = (...args) => globalThis.fetch(...args)) {
  if (!key) return { status: 'manual', results: [] };
  const timeout = lookupSignal(8000);
  try {
    const response = await request(`${hibp}/api/v3/breachedaccount/${encodeURIComponent(email)}?truncateResponse=false`, {
      headers: { ...headers, 'hibp-api-key': key },
      redirect: 'error',
      signal: timeout.signal,
    });
    if (response.status === 404) return { status: 'checked', results: [] };
    if (response.status === 401 || response.status === 403) return { status: 'credentials', results: [] };
    if (response.status === 429) return { status: 'limited', results: [] };
    if (!response.ok) return { status: 'unavailable', results: [] };
    const data = await response.json();
    if (!Array.isArray(data)) return { status: 'unavailable', results: [] };
    return {
      status: 'checked',
      results: data.map(breachSummary),
    };
  } catch {
    return { status: 'unavailable', results: [] };
  } finally {
    timeout.clear();
  }
}

const streamContentType = 'application/x-ndjson; charset=utf-8';

let automatedUsernameChecks;
function usernameChecks() {
  if (automatedUsernameChecks) return automatedUsernameChecks;
  const describe = (name, run, category) => ({
    id: name.toLowerCase().replace(/[^a-z0-9]+/g, '-'), name, category: usernameCategory(name, category), run,
  });
  const direct = sources.map(source => describe(source.name, (value, request, timeoutMs) =>
    checkUsernameSource(source, value, request, timeoutMs)));
  const pages = usernamePageChecks().map(({ rule, timeout }) => describe(rule.name === 'YouTube User2' ? 'YouTube' : rule.name,
    (value, request, timeoutMs) => checkPublicPage(rule, value, request, timeoutMs ?? (rule.name === 'YouTube User2' ? 6500 : timeout)), rule.cat));
  const priority = new Set(['Instagram', 'TikTok', 'YouTube', 'X']);
  automatedUsernameChecks = [
    ...direct.slice(0, 2), ...pages.filter(check => priority.has(check.name)),
    ...direct.slice(2), ...pages.filter(check => !priority.has(check.name)),
  ];
  return automatedUsernameChecks;
}

function usernameStreamInfo() {
  const checks = usernameChecks();
  return {
    batchSize: usernameBatchSize,
    checkIds: checks.map(check => check.id),
    checkNames: Object.fromEntries(checks.map(({ id, name }) => [id, name])),
    checkCategories: Object.fromEntries(checks.map(({ id, category }) => [id, category])),
  };
}

function usernameOutcomeStream(value, input, options = {}) {
  const checks = usernameChecks();
  const { offset, checkIds } = input;
  if (!accountName.test(value) || !Number.isSafeInteger(offset) ||
      offset < 0 || offset >= checks.length || offset % usernameBatchSize !== 0) return null;
  const batch = checks.slice(offset, offset + usernameBatchSize);
  if (checkIds !== undefined && (!Array.isArray(checkIds) || !checkIds.length ||
      checkIds.length > batch.length || new Set(checkIds).size !== checkIds.length ||
      !checkIds.every(id => batch.some(check => check.id === id)))) return null;

  const selected = checkIds ? batch.filter(check => checkIds.includes(check.id)) : batch;
  const upstream = options.request ?? ((...args) => globalThis.fetch(...args));
  const encoder = new TextEncoder();
  const cancellation = new AbortController();
  const send = (url, init) => upstream(url, {
    ...init, signal: AbortSignal.any([cancellation.signal, init.signal]),
  });
  return new ReadableStream({
    async start(controller) {
      await Promise.all(selected.map(async ({ id, name, run }) => {
        const result = await run(value, send, options.timeoutMs);
        if (!cancellation.signal.aborted) {
          controller.enqueue(encoder.encode(JSON.stringify({ checkId: id, result: { ...result, source: name } }) + '\n'));
        }
      }));
      if (!cancellation.signal.aborted) controller.close();
    },
    cancel() { cancellation.abort(); },
  });
}

async function checkDomain(domain) {
  let timeout;
  try {
    const deadline = new Promise((_, reject) => {
      timeout = setTimeout(() => reject(new Error('DNS timeout')), 4500);
    });
    const records = await Promise.race([resolveMx(domain), deadline]);
    if (records.length === 1 && records[0].priority === 0 && ['', '.'].includes(records[0].exchange)) {
      return { domain, status: 'null', hosts: [] };
    }
    const hosts = records.map(record => record.exchange).filter(Boolean);
    return { domain, status: hosts.length ? 'found' : 'missing', hosts };
  } catch (error) {
    const status = { ENODATA: 'missing', ENOTFOUND: 'unknown-domain' }[error.code] ?? 'unavailable';
    return { domain, status, hosts: [] };
  } finally {
    clearTimeout(timeout);
  }
}

const assets = new Map([
  ['/', ['../ui/index.html', 'text/html']],
  ['/app.js', ['../ui/app.js', 'text/javascript']],
  ['/style.css', ['../ui/style.css', 'text/css']],
  ['/orbital-sphere.css', ['../ui/orbital-sphere.css', 'text/css']],
  ['/orbital-sphere.js', ['../../docs/orbital-sphere.js', 'text/javascript']],
  ['/investigation.mjs', ['../engine/investigation.mjs', 'text/javascript']],
  ['/username-scan.mjs', ['../engine/username-scan.mjs', 'text/javascript']],
  ['/inbox', ['../ui/inbox.html', 'text/html']],
  ['/inbox.mjs', ['../engine/inbox.mjs', 'text/javascript']],
  ['/inbox-page.mjs', ['../ui/inbox-page.mjs', 'text/javascript']],
  ['/ghostcheck-logo.png', ['../../docs/ghostcheck-logo.png', 'image/png']],
]);

function json(response, status, data) {
  response.writeHead(status, { 'Content-Type': 'application/json; charset=utf-8' });
  response.end(JSON.stringify(data));
}

export function createApp(streamOptions = {}) {
  return createServer(async (request, response) => {
    response.setHeader('Cache-Control', 'no-store');
    response.setHeader('X-Content-Type-Options', 'nosniff');
    response.setHeader('Referrer-Policy', 'no-referrer');
    response.setHeader('Content-Security-Policy', "default-src 'self'; base-uri 'none'; form-action 'self'; frame-ancestors 'none'; " + profileImagePolicy);
    if (request.headers.host !== '127.0.0.1:4177' && request.headers.host !== 'localhost:4177') {
      return json(response, 403, { error: 'Open the app using its local address.' });
    }
    try {
      const path = new URL(request.url, origin).pathname;
      if (request.method === 'GET' && assets.has(path)) {
        const [file, type] = assets.get(path);
        const contents = await readFile(new URL(file, import.meta.url));
        if (path === '/inbox') {
          response.setHeader('Content-Security-Policy', "default-src 'self'; base-uri 'none'; form-action 'none'; frame-ancestors 'none'; connect-src 'none'");
        }
        const contentType = type.startsWith('image/') ? type : `${type}; charset=utf-8`;
        response.writeHead(200, { 'Content-Type': contentType });
        return response.end(contents);
      }
      const key = process.env.HIBP_API_KEY?.trim();
      if (request.method === 'GET' && path === '/api/settings') {
        return json(response, 200, { emailApi: Boolean(key), sources: sources.map(source => source.name), usernameScan: usernameScanInfo(), usernameMap: usernameMapSources(), usernameStream: usernameStreamInfo() });
      }
      if (request.method !== 'POST' || path !== '/api/lookup') {
        return json(response, 404, { error: 'Page not found.' });
      }
      if (request.headers.origin !== 'http://' + request.headers.host || request.headers['content-type'] !== 'application/json') {
        return json(response, 403, { error: 'Searches must come from the local dashboard.' });
      }
      let body = '';
      request.setEncoding('utf8');
      for await (const chunk of request) {
        body += chunk;
        if (body.length > 2048) return json(response, 413, { error: 'Search is too long.' });
      }
      let input;
      try {
        input = JSON.parse(body);
      } catch {
        return json(response, 400, { error: 'Invalid search request.' });
      }
      const value = typeof input?.value === 'string' ? input.value.trim() : '';
      if (input?.mode === 'username-profile') {
        if (!accountName.test(value) || !['youtube', 'tiktok'].includes(input.checkId)) {
          return json(response, 400, { error: 'Invalid profile details request.' });
        }
        const profile = await usernameProfileDetails(input.checkId, value, streamOptions.request, streamOptions.timeoutMs);
        return json(response, 200, { profile });
      }
      if (input?.mode === 'username-stream') {
        const stream = usernameOutcomeStream(value, input, streamOptions);
        if (!stream) return json(response, 400, { error: 'Invalid username scan batch.' });
        response.writeHead(200, { 'Content-Type': streamContentType });
        const reader = stream.getReader();
        const cancel = () => reader.cancel().catch(() => {});
        response.once('close', cancel);
        try {
          while (true) {
            const { value: line, done } = await reader.read();
            if (done || response.destroyed) break;
            response.write(line);
          }
          response.end();
        } finally {
          response.off('close', cancel);
          await cancel();
          reader.releaseLock();
        }
        return;
      }
      if (input?.mode === 'discord' && discordId.test(value)) {
        return json(response, 200, { results: [discordProfile(value)] });
      }
      if (input?.mode === 'github-profile' && /^[a-z\d][a-z\d-]{0,38}$/i.test(value)) {
        return json(response, 200, { connections: await githubConnections(value, undefined, process.env.FOOTPRINT_GITHUB_TOKEN?.trim()) });
      }
      if (input?.mode === 'social-profile' && ['tiktok', 'instagram'].includes(input.platform) && /^[a-z\d_.]{1,30}$/i.test(value) && !/^\.+$/.test(value)) {
        return json(response, 200, { results: [await socialProfile(input.platform, value)] });
      }
      if (input?.mode === 'username' && accountName.test(value)) {
        return json(response, 200, { ...await usernameReport(value, checkUsername, process.env.FOOTPRINT_GITHUB_TOKEN?.trim()), usernameScan: usernameScanInfo() });
      }
      const scan = usernameScanInfo();
      if (input?.mode === 'username-batch' && accountName.test(value) && Number.isSafeInteger(input.offset) &&
        input.offset >= 0 && input.offset < scan.extra && input.offset % scan.batchSize === 0) {
        return json(response, 200, await scanUsernameBatch(value, input.offset));
      }
      if (input?.mode === 'breach-domain') {
        const history = await checkWebsiteBreaches(value);
        return json(response, history.status === 'invalid' ? 400 : 200, history.status === 'invalid'
          ? { error: 'Enter a website domain, such as example.com.' } : history);
      }
      if (input?.mode === 'email' && value.length <= 254 && /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(value)) {
        const [exposure, dns, connections, githubEmail, githubCommits, publicEmail, registrations] = await Promise.all([
          checkEmail(value, input.breachConsent === true ? key : undefined),
          checkDomain(value.split('@')[1].toLowerCase()),
          input.profileConsent === true ? gravatarConnections(value, undefined, process.env.GRAVATAR_API_KEY?.trim()) : { status: 'skipped', links: [] },
          input.githubConsent === true ? githubEmailConnections(value, undefined, process.env.FOOTPRINT_GITHUB_TOKEN?.trim()) : { status: 'skipped', links: [] },
          input.githubConsent === true ? githubCommitConnections(value, undefined, process.env.FOOTPRINT_GITHUB_TOKEN?.trim()) : { status: 'skipped', links: [] },
          input.publicEmailConsent === true ? publicEmailEvidence(value) : [],
          input.registrationConsent === true ? emailRegistrationChecks(value) : [],
        ]);
        return json(response, 200, { ...exposure, dns, connections, githubEmail, githubCommits, publicEmail, registrations });
      }
      return json(response, 400, { error: 'Enter a valid email address or username for the selected search.' });
    } catch {
      if (!response.headersSent) json(response, 500, { error: 'The lookup could not be completed. Try again.' });
      else response.end();
    }
  });
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  createApp().listen(4177, '127.0.0.1', () => console.log(`Ghostcheck is ready at ${origin}`));
}
