import { decodeProfileEntities, instagramMetadata, normalizeProfile, profileMeta, tiktokProfileData, xProfileData, youtubeAboutData, youtubeInitialData, youtubeProfileData } from './profile-data.mjs';
import rules from './username-rules.json' with { type: 'json' };
import extendedRules from './extended-username-rules.json' with { type: 'json' };

export const usernameBatchSize = 6;

export async function publicEmailEvidence(email, request = (...args) => globalThis.fetch(...args)) {
  return Promise.all([launchpadEmailEvidence(email, request), openPgpEmailEvidence(email, request)]);
}

export async function emailRegistrationChecks(email, request = (...args) => globalThis.fetch(...args)) {
  const headers = { Accept: 'application/json' };
  const spotifyQuery = new URLSearchParams({ validate: '1', email });
  const xQuery = new URLSearchParams({ email });
  const [spotify, x] = await Promise.all([
    jsonFrom(`https://spclient.wg.spotify.com/signup/public/v1/account?${spotifyQuery}`, request, headers),
    jsonFrom(`https://api.twitter.com/i/users/email_available.json?${xQuery}`, request, headers),
  ]);
  const spotifyStatus = { 1: 'available', 20: 'registered' }[spotify.data?.status];
  const xStatus = x.data?.taken === true ? 'registered'
    : x.data?.taken === false && x.data?.valid === true ? 'available' : undefined;
  const status = (result, signal) => result.status === 429 ? 'limited'
    : result.status === 200 && signal ? signal : 'unavailable';
  return [
    { source: 'Spotify', status: status(spotify, spotifyStatus) },
    { source: 'X', status: status(x, xStatus) },
  ];
}

async function launchpadEmailEvidence(email, request) {
  const source = 'Launchpad';
  const query = new URLSearchParams({ 'ws.op': 'getByEmail', email });
  const { status, data } = await jsonFrom(`https://api.launchpad.net/1.0/people?${query}`, request, { Accept: 'application/json' });
  const empty = status => ({ source, status, links: [] });
  if (status === 429) return empty('limited');
  if (status !== 200) return empty('unavailable');
  if (data === null || data?.hide_email_addresses === true) return empty('missing');

  if (data?.is_team !== false || typeof data.name !== 'string' || !/^[a-z\d][a-z\d.+-]{0,63}$/i.test(data.name)) {
    return empty('unavailable');
  }
  const profile = `https://launchpad.net/~${data.name}`;
  if (data.web_link !== profile) return empty('unavailable');

  const link = connection(profile, source, profile, 'Launchpad’s public directory returned this profile for the exact email address.');
  return { source, status: 'checked', links: [{ ...link, title: `Launchpad · ${data.name}`, pivot: /^[a-z\d][a-z\d_.-]{0,62}$/i.test(data.name) ? data.name : null }] };
}

async function openPgpEmailEvidence(email, request) {
  const source = 'keys.openpgp.org';
  const url = `https://keys.openpgp.org/vks/v1/by-email/${encodeURIComponent(email)}`;
  const empty = status => ({ source, status, links: [] });
  try {
    const response = await request(url, {
      headers: { Accept: 'application/pgp-keys' },
      redirect: 'manual',
      signal: AbortSignal.timeout(5000),
    });
    if (!response.ok || response.headers.get('content-type')?.split(';')[0] !== 'application/pgp-keys') {
      await response.body?.cancel().catch(() => {});
      if (response.status === 404) return empty('missing');
      return empty(response.status === 429 ? 'limited' : 'unavailable');
    }
    const prefix = await readPrefix(response, 80);
    if (!prefix.startsWith('-----BEGIN PGP PUBLIC KEY BLOCK-----')) return empty('unavailable');
    const link = connection(url, source, url, 'A public key is published for this exact email. The keyserver requires verification and opt-in.');
    return { source, status: 'checked', links: [{ ...link, title: 'Verified email on a public OpenPGP key' }] };
  } catch {
    return empty('unavailable');
  }
}

export async function socialProfile(platform, username, request = (...args) => globalThis.fetch(...args), timeoutMs = 5000) {
  if (platform === 'instagram') return checkInstagram(username, request, timeoutMs);
  const url = `https://www.tiktok.com/@${encodeURIComponent(username)}`;
  const query = new URLSearchParams({ url });
  const { status, data } = await jsonFrom(`https://www.tiktok.com/oembed?${query}`, request, { Accept: 'application/json' }, timeoutMs, [400]);
  const author = publicLink(data?.author_url);
  if (status === 200 && ['www.tiktok.com', 'tiktok.com'].includes(author?.hostname) &&
      author.pathname.replace(/\/$/, '').toLowerCase() === `/@${username.toLowerCase()}`) {
    return { source: 'TikTok', url, status: 'found', checkedAt: new Date().toISOString(), detail: 'TikTok returned this exact creator handle.',
      profile: normalizeProfile({ handle: author.pathname.replace(/^\/@|\/$/g, ''), name: data.author_name }),
      evidence: 'https://www.tiktok.com/oembed?' + query,
    };
  }
  if (status === 400 && data?.code === 400) {
    return { source: 'TikTok', url, status: 'missing', checkedAt: new Date().toISOString(), detail: 'TikTok returned its missing-profile response.' };
  }
  if (status === 200 && typeof data?.author_url === 'string') {
    return { source: 'TikTok', url, status: 'candidate', checkedAt: new Date().toISOString(),
      detail: 'TikTok returned a creator embed with a different handle.' };
  }
  return { source: 'TikTok', url, status: 'unavailable', checkedAt: new Date().toISOString(), detail: status === 404
    ? 'TikTok returned no embed for this handle. Profile existence is inconclusive.'
    : 'TikTok did not return an exact creator handle.' };
}

async function readPrefix(response, limit = 768 * 1024) {
  if (!response.body) return '';
  const reader = response.body.getReader();
  const decoder = new TextDecoder();
  let length = 0;
  let content = '';
  try {
    while (length < limit) {
      const { value, done } = await reader.read();
      if (done) break;
      content += decoder.decode(value.subarray(0, limit - length), { stream: true });
      length += value.length;
    }
    return content + decoder.decode();
  } finally {
    await reader.cancel().catch(() => {});
  }
}

function blockedPage(title) {
  return /^(?:log\s*in|sign\s*(?:in|up)|just a moment|access denied|attention required|verify you are human|security check|challenge)\b/i.test(title.trim());
}

function identifiesProfile(body, response, url, username) {
  const fields = ['username', 'user_name', 'handle', 'screen_name'];
  const exactHandle = handle => typeof handle === 'string' && handle.toLowerCase() === username.toLowerCase();
  if (response.headers.get('content-type')?.includes('json')) {
    let data;
    try {
      data = JSON.parse(body);
    } catch {
      return false;
    }
    const profile = Array.isArray(data) && data.length === 1 ? data[0] : data?.profile ?? data?.user ?? data;
    return fields.some(field => exactHandle(profile?.[field]));
  }

  const canonical = (body.match(/<link\s[^>]+>/gi) ?? []).find(tag => /\brel=(["'])canonical\1/i.test(tag));
  const href = canonical?.match(/\bhref=(["'])(.*?)\1/i)?.[2];
  if (!href) return false;
  const target = new URL(url);
  const reported = URL.parse(href, target);
  if (!reported || reported.hostname.replace(/^www\./, '') !== target.hostname.replace(/^www\./, '') ||
      reported.pathname.replace(/\/$/, '') !== target.pathname.replace(/\/$/, '')) return false;
  const handles = body.matchAll(/"(?:username|user_name|handle|screen_name)"\s*:\s*"([a-z\d_.-]+)"/gi);
  return Array.from(handles).some(([, handle]) => exactHandle(handle));
}

async function checkInstagram(username, request, timeoutMs = 5500) {
  const url = `https://www.instagram.com/${encodeURIComponent(username)}/`;
  const row = { source: 'Instagram', url, checkedAt: new Date().toISOString() };
  const unavailable = detail => ({ ...row, status: 'unavailable', detail });
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), timeoutMs);
  try {
    const response = await request(url, {
      credentials: 'omit', redirect: 'manual', signal: controller.signal,
      headers: { Accept: 'text/html' },
    });
    if (response.status !== 200) {
      await response.body?.cancel().catch(() => {});
      const location = response.headers.get('location') ?? '';
      return unavailable(/\/(?:accounts\/login|challenge)(?:[/?#]|$)/i.test(location)
        ? 'Instagram showed a sign-in screen to the signed-out check.'
        : response.status === 429 ? 'Instagram rate-limited the signed-out check.'
          : `Instagram did not return a public profile page (HTTP ${response.status}).`);
    }
    const page = await readPrefix(response);
    const title = page.match(/<title[^>]*>([^<]*)<\/title>/i)?.[1] ?? '';
    if (blockedPage(title) || /<form\b[^>]*\baction=["'][^"']*\/(?:accounts\/login|challenge)\b/i.test(page)) {
      return unavailable('Instagram showed a sign-in or verification screen to the signed-out check.');
    }
    const meta = profileMeta(page);
    const handle = username.toLowerCase();
    const verifiedTitle = [meta['og:title'], decodeProfileEntities(title)]
      .find(name => name?.toLowerCase().includes(`(@${handle})`) && /instagram/i.test(name));
    if (verifiedTitle) {
      return { ...row, status: 'found', detail: 'Instagram returned public profile metadata for this exact username while signed out.',
        profile: instagramMetadata(page, meta, verifiedTitle, username) };
    }
    return unavailable('Instagram did not expose enough information to verify this username while signed out.');
  } catch {
    return unavailable(controller.signal.aborted ? 'The signed-out Instagram check timed out.' : 'The signed-out check could not reach Instagram.');
  } finally {
    clearTimeout(timer);
  }
}

async function readPriorityPage(url, request, timeoutMs) {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), timeoutMs);
  try {
    const response = await request(url, {
      redirect: 'manual', signal: controller.signal, credentials: 'omit',
      headers: { Accept: 'text/html', 'Accept-Language': 'en-US,en;q=0.9' },
    });
    if (response.ok) return await readPrefix(response, 4 * 1024 * 1024);
    await response.body?.cancel().catch(() => {});
    return [502, 503, 504].includes(response.status) ? null : '';
  } catch {
    return null;
  } finally {
    clearTimeout(timer);
  }
}

export async function usernameProfileDetails(checkId, username, request = (...args) => globalThis.fetch(...args), timeoutMs = 5500) {
  const encoded = encodeURIComponent(username);
  const url = checkId === 'youtube' ? 'https://www.youtube.com/@' + encoded + '/about?hl=en'
    : 'https://www.tiktok.com/embed/@' + encoded;
  let page = await readPriorityPage(url, request, timeoutMs);
  if (page === null && checkId === 'tiktok') page = await readPriorityPage(url, request, timeoutMs);
  if (!page) return null;
  let profile;
  try { profile = checkId === 'youtube' ? youtubeAboutData(page, username) : tiktokProfileData(page, username); }
  catch { return null; }
  return profile && Object.keys(profile).length ? { ...profile, enrichmentSource: url } : null;
}

export async function checkPublicPage(rule, username, request, timeoutMs) {
  const account = encodeURIComponent(username);
  if (rule.name === 'Instagram') return checkInstagram(username, request, timeoutMs);
  if (rule.name === 'TikTok') return socialProfile('tiktok', username, request, timeoutMs);
  const url = (rule.uri_pretty ?? rule.uri_check).replaceAll('{account}', account);
  const youtube = rule.name === 'YouTube User2';
  const row = { source: rule.name, url, checkedAt: new Date().toISOString() };
  if (rule.name === 'X') {
    const profile = xProfileData(await readPriorityPage(url, request, timeoutMs) ?? '', username);
    if (profile) return { ...row, status: 'found', detail: 'X returned a public profile for the exact handle.', profile };
  }
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), timeoutMs);
  try {
    const endpoint = rule.uri_check.replaceAll('{account}', account);
    const response = await request(youtube ? endpoint + '?hl=en' : endpoint, {
      redirect: 'manual', signal: controller.signal,
    });
    if (response.status !== rule.e_code && response.status !== rule.m_code) {
      await response.body?.cancel().catch(() => {});
      const location = response.headers.get('location') ?? '';
      const detail = response.status === 429 ? 'Platform rate-limited the check.'
        : /\/(?:login|signin|sign-in|challenge)(?:[/?#]|$)/i.test(location) ? 'Platform redirected to a sign-in or verification page.'
          : `Profile could not be verified (HTTP ${response.status}).`;
      return { ...row, status: 'unavailable', detail };
    }
    const body = await readPrefix(response, youtube ? 4 * 1024 * 1024 : undefined);
    if (youtube && response.ok) {
      const profile = youtubeProfileData(youtubeInitialData(body), username);
      if (profile) return { ...row, status: 'found', detail: 'YouTube channel metadata listed the exact handle.', profile };
    }
    const title = body.match(/<title[^>]*>([^<]*)<\/title>/i)?.[1] ?? '';
    if (blockedPage(title)) return { ...row, status: 'unavailable', detail: 'Platform returned a sign-in or verification page.' };
    const missing = response.status === rule.m_code &&
      (rule.m_string ? body.includes(rule.m_string) : response.status === 404);
    const profileMarker = response.status === rule.e_code && rule.e_string && body.includes(rule.e_string);
    if (missing && !profileMarker) return { ...row, status: 'missing', detail: 'Platform returned its missing-profile response.' };
    if (profileMarker && !missing) {
      const exact = !youtube && identifiesProfile(body, response, url, username);
      if (exact || rule.name === 'Scratch') {
        return { ...row, status: 'found', detail: exact ? 'Public profile response contained the exact handle.' : 'Scratch reported that the exact username exists.' };
      }
      return { ...row, status: 'candidate', detail: 'Platform returned a profile-like page. The exact handle needs a manual check.' };
    }
    return { ...row, status: 'unavailable', detail: missing ? 'Platform returned conflicting profile signals.' : 'Platform response did not identify a profile or a missing account.' };
  } catch {
    return { ...row, status: 'unavailable', detail: controller.signal.aborted ? 'Platform check timed out.' : 'The profile page could not be checked.' };
  } finally {
    clearTimeout(timer);
  }
}

export async function checkPublicPages(username, request = (...args) => globalThis.fetch(...args), selectedRules = rules, timeoutMs = 5500) {
  return Promise.all(selectedRules.map(rule => checkPublicPage(rule, username, request, timeoutMs)));
}

export function usernamePageChecks() {
  return [
    ...rules.map(rule => ({ rule, timeout: 5500 })),
    ...extendedRules.map(rule => ({ rule, timeout: 3500 })),
  ];
}

export async function scanUsernameBatch(username, offset) {
  const batch = extendedRules.slice(offset, offset + usernameBatchSize);
  return {
    results: await checkPublicPages(username, undefined, batch, 3500),
  };
}

export function usernameScanInfo() {
  return { extra: extendedRules.length, batchSize: usernameBatchSize };
}

export function usernamePageSources() {
  const describe = rule => ({ name: rule.name, category: rule.cat ?? 'misc' });
  return { primary: rules.map(describe), extended: extendedRules.map(describe) };
}

function publicLink(value) {
  if (typeof value !== 'string' || !value.trim()) return null;
  try {
    const raw = value.trim();
    const url = new URL(raw.includes('://') ? raw : `https://${raw}`);
    if (!['https:', 'http:'].includes(url.protocol) || url.username || url.password || !url.hostname.includes('.')) return null;
    return url;
  } catch {
    return null;
  }
}

function connection(value, source, evidence, detail) {
  const url = publicLink(value);
  if (!url) return null;
  const host = url.hostname.replace(/^www\./, '');
  const path = url.pathname.split('/').filter(Boolean);
  const discord = host === 'discord.com' && path[0] === 'users' && /^\d{17,20}$/.test(path[1] ?? '');
  const handleIndex = { 'steamcommunity.com': 1, 'bsky.app': 1, 'reddit.com': 1 }[host] ?? 0;
  const handle = path[handleIndex]?.replace(/^@/, '');
  const handleHosts = ['github.com', 'gitlab.com', 'dev.to', 'bsky.app', 'youtube.com', 'tiktok.com', 'instagram.com', 'twitch.tv', 'reddit.com', 'steamcommunity.com', 'x.com', 't.me'];
  const validPath = host === 'steamcommunity.com' ? path[0] === 'id' && path.length === 2
    : host === 'bsky.app' ? path[0] === 'profile' && path.length === 2
      : host === 'reddit.com' ? ['u', 'user'].includes(path[0]) && path.length === 2
        : ['youtube.com', 'tiktok.com'].includes(host) ? path.length === 1 && path[0].startsWith('@')
          : path.length === 1;
  const githubPage = host === 'github.com' && ['about', 'contact', 'enterprise', 'explore', 'features', 'login', 'marketplace', 'pricing', 'security', 'settings', 'topics', 'trending'].includes(handle?.toLowerCase());
  const pivot = discord ? path[1] : handleHosts.includes(host) && validPath && !githubPage && /^[a-z\d][a-z\d_.-]{0,62}$/i.test(handle ?? '') ? handle : null;
  return { title: discord ? 'Discord profile' : host, url: url.href, source, evidence, detail, pivot };
}

function distinct(links) {
  const unique = new Map();
  for (const link of links.filter(Boolean)) {
    const key = `${link.evidence}|${link.url}`;
    if (!unique.has(key)) unique.set(key, link);
  }
  return [...unique.values()];
}

async function jsonFrom(url, request, headers = {}, timeoutMs = 5000, readStatuses = []) {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), timeoutMs);
  try {
    const response = await request(url, { headers, signal: controller.signal, redirect: 'manual' });
    return { status: response.status, data: response.ok || readStatuses.includes(response.status) ? await response.json() : null };
  } catch {
    return { status: 0, data: null };
  } finally {
    clearTimeout(timer);
  }
}

export async function githubConnections(username, request = (...args) => globalThis.fetch(...args), token) {
  const account = encodeURIComponent(username);
  const evidence = `https://github.com/${account}`;
  const api = `https://api.github.com/users/${account}`;
  const headers = githubSearchHeaders(token);
  const [profile, social] = await Promise.all([jsonFrom(api, request, headers), jsonFrom(`${api}/social_accounts`, request, headers)]);
  if (profile.status === 404 && social.status === 404) return { status: 'profile-missing', links: [] };
  const links = distinct([
    connection(profile.data?.blog, 'GitHub', evidence, 'Website published on this GitHub profile'),
    ...(Array.isArray(social.data) ? social.data.map(item => connection(item?.url, 'GitHub', evidence, 'Social link published on this GitHub profile')) : []),
  ]);
  const answered = [profile, social].filter(result => result.status === 200).length;
  const report = { status: answered === 2 ? 'checked' : answered === 1 ? 'partial' : 'unavailable', links };
  if (profile.status === 200 && typeof profile.data?.login === 'string' && profile.data.login.toLowerCase() === username.toLowerCase()) {
    const { name, bio, created_at, email } = profile.data;
    const address = typeof email === 'string' ? email.trim() : '';
    const usableEmail = address.length <= 254 && /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(address) && !/(?:@|\.)noreply\.github\.com$/i.test(address);
    report.githubProfile = {
      url: evidence,
      name: typeof name === 'string' ? name : null,
      bio: typeof bio === 'string' ? bio : null,
      joined: typeof created_at === 'string' ? created_at.match(/^\d{4}-\d{2}-\d{2}(?=T)/)?.[0] ?? null : null,
      email: usableEmail ? address : null,
    };
  }
  return report;
}

export async function gravatarConnections(email, request = (...args) => globalThis.fetch(...args), apiKey) {
  const bytes = await crypto.subtle.digest('SHA-256', new TextEncoder().encode(email.trim().toLowerCase()));
  const hash = Array.from(new Uint8Array(bytes), byte => byte.toString(16).padStart(2, '0')).join('');
  const endpoint = apiKey ? `https://api.gravatar.com/v3/profiles/${hash}` : `https://gravatar.com/${hash}.json`;
  const headers = { Accept: 'application/json', ...(apiKey && { Authorization: `Bearer ${apiKey}` }) };
  const { status, data } = await jsonFrom(endpoint, request, headers);
  if (status === 404) return { status: 'missing', links: [] };
  if (status === 429) return { status: 'unavailable', links: [], detail: 'Gravatar rate-limited the check.' };
  const record = apiKey ? data : data?.entry?.[0];
  const profile = publicLink(apiKey ? record?.profile_url : record?.profileUrl);
  if (profile?.origin !== 'https://gravatar.com') return { status: 'unavailable', links: [] };
  const accounts = apiKey ? record.verified_accounts : record.accounts;
  const websites = apiKey ? record.links : record.urls;
  const links = distinct([
    connection(profile.href, 'Gravatar', profile.href, 'Public Gravatar profile returned for the email hash'),
    ...(Array.isArray(accounts) ? accounts.filter(item => item && item.is_hidden !== true).map(item => {
      const verified = apiKey || item.verified === true || item.verified === 'true';
      return connection(item.url, 'Gravatar', profile.href, verified
        ? 'Account listed as verified by Gravatar'
        : 'Account link published on the Gravatar profile');
    }) : []),
    ...(Array.isArray(websites) ? websites.map(item => connection(item?.url, 'Gravatar', profile.href, 'Link published on the Gravatar profile')) : []),
  ]);
  return { status: 'checked', links };
}

function githubSearchHeaders(token) {
  return { 'User-Agent': 'Footprint/1.0', Accept: 'application/vnd.github+json',
    ...(token && { Authorization: `Bearer ${token}` }) };
}

function githubSearchError(status) {
  return { status: 'unavailable', links: [], detail: status === 429 || status === 403
    ? 'GitHub denied or rate-limited the check.'
    : 'GitHub did not return usable results.' };
}

export async function githubEmailConnections(email, request = (...args) => globalThis.fetch(...args), token) {
  const normalized = email.trim().toLowerCase();
  const headers = githubSearchHeaders(token);
  const query = new URLSearchParams({ q: `${normalized} in:email`, per_page: '8' });
  const search = await jsonFrom(`https://api.github.com/search/users?${query}`, request, headers);
  if (search.status !== 200 || !Array.isArray(search.data?.items)) return githubSearchError(search.status);
  const profiles = await Promise.all(search.data.items.map(async item => {
    const handle = item?.login;
    if (typeof handle !== 'string' || !/^[a-z\d][a-z\d-]{0,38}$/i.test(handle)) return { status: 0 };
    return jsonFrom(`https://api.github.com/users/${encodeURIComponent(handle)}`, request, headers);
  }));
  const links = distinct(profiles.filter(profile => typeof profile.data?.email === 'string' && profile.data.email.trim().toLowerCase() === normalized &&
    /^[a-z\d][a-z\d-]{0,38}$/i.test(profile.data?.login ?? '')).map(({ data }) => {
    const url = `https://github.com/${encodeURIComponent(data.login)}`;
    return { ...connection(url, 'GitHub', url, 'This public profile lists the exact email address'), title: `GitHub · @${data.login}` };
  }));
  const partial = search.data.incomplete_results || search.data.total_count > profiles.length ||
    profiles.some(profile => ![200, 404].includes(profile.status) || (profile.status === 200 && !profile.data?.email && !token));
  return { status: partial ? 'partial' : 'checked', links };
}

export async function githubCommitConnections(email, request = (...args) => globalThis.fetch(...args), token) {
  const normalized = email.trim().toLowerCase();
  const headers = githubSearchHeaders(token);
  const query = new URLSearchParams({ q: `author-email:${normalized}`, per_page: '25' });
  const search = await jsonFrom(`https://api.github.com/search/commits?${query}`, request, headers);
  if (search.status !== 200 || !Array.isArray(search.data?.items)) return githubSearchError(search.status);

  const accounts = new Map();
  let unlinked = 0;
  for (const item of search.data.items) {
    if (typeof item?.commit?.author?.email !== 'string' || item.commit.author.email.trim().toLowerCase() !== normalized) continue;
    const handle = item.author?.login;
    const evidence = publicLink(item.html_url);
    if (typeof handle !== 'string' || !/^[a-z\d][a-z\d-]{0,38}$/i.test(handle) ||
      evidence?.origin !== 'https://github.com' || !/^\/[^/]+\/[^/]+\/commit\/[a-f\d]{40}\/?$/i.test(evidence.pathname)) {
      unlinked++;
      continue;
    }
    const key = handle.toLowerCase();
    if (accounts.has(key)) continue;
    const url = `https://github.com/${handle}`;
    accounts.set(key, {
      ...connection(url, 'GitHub commits', evidence.href, 'This public commit lists the exact author email and GitHub links the commit to this account.'),
      title: `GitHub · @${handle}`,
    });
  }
  const partial = search.data.incomplete_results || search.data.total_count > search.data.items.length;
  return { status: partial ? 'partial' : 'checked', links: [...accounts.values()], unlinked };
}

export async function usernameReport(username, checkUsername, githubToken) {
  const [standard, pages] = await Promise.all([checkUsername(username), checkPublicPages(username)]);
  const checked = new Set(pages.map(item => item.source));
  const results = [...standard.filter(item => item.status !== 'manual' || !checked.has(item.source)), ...pages];
  const eligible = standard.filter(item => item.status === 'found' && ['GitHub', 'Bluesky', 'DEV Community'].includes(item.source));
  if (!eligible.length) return { results, connections: { status: 'skipped', links: [] } };
  const reports = await Promise.all(eligible.map(row => row.source === 'GitHub'
    ? githubConnections(username, undefined, githubToken) : profileConnections(row)));
  const links = distinct(reports.flatMap(report => report.links));
  const status = reports.every(report => report.status === 'checked') ? 'checked'
    : reports.some(report => report.status !== 'unavailable') ? 'partial' : 'unavailable';
  const githubProfile = reports.find(report => report.githubProfile)?.githubProfile;
  return { results, connections: { status, links, ...(githubProfile && { githubProfile }) } };
}

async function profileConnections(row, request = (...args) => globalThis.fetch(...args)) {
  const url = new URL(row.url);
  const handle = encodeURIComponent(url.pathname.split('/').filter(Boolean).at(-1));
  if (row.source === 'DEV Community') {
    const { status, data } = await jsonFrom(`https://dev.to/api/users/by_username?url=${handle}`, request);
    if (status !== 200) return { status: 'unavailable', links: [] };
    return { status: 'checked', links: distinct([
      connection(data?.website_url, row.source, row.url, 'Website published on this DEV profile'),
      data?.github_username && connection(`https://github.com/${encodeURIComponent(data.github_username)}`, row.source, row.url, 'GitHub username published on this DEV profile'),
      data?.twitter_username && connection(`https://x.com/${encodeURIComponent(data.twitter_username)}`, row.source, row.url, 'X username published on this DEV profile'),
    ]) };
  }
  const { status, data } = await jsonFrom(`https://public.api.bsky.app/xrpc/app.bsky.actor.getProfile?actor=${handle}`, request);
  if (status !== 200) return { status: 'unavailable', links: [] };
  const urls = typeof data?.description === 'string' ? data.description.match(/https?:\/\/[^\s<>"']+/g) ?? [] : [];
  return { status: 'checked', links: distinct(urls.map(value =>
    connection(value.replace(/[.,!?;)\]]+$/, ''), row.source, row.url, 'URL published in this Bluesky bio'),
  )) };
}
