import { request as httpRequest } from 'node:http';
import { Readable } from 'node:stream';
import assert from 'node:assert/strict';
import test from 'node:test';
import { checkEmail, checkUsername } from '../server/server.mjs';
import * as server from '../server/server.mjs';
import { checkPublicPages, githubCommitConnections, githubConnections, githubEmailConnections, gravatarConnections, socialProfile } from '../engine/connections.mjs';
import * as connections from '../engine/connections.mjs';

const json = (value, status = 200) => Response.json(value, { status });

test('public website breach history uses a domain only and requires no subscription key', async () => {
  const history = await server.checkWebsiteBreaches('Example.NET', async (input, options) => {
    const url = new URL(input);
    assert.equal(url.origin + url.pathname, 'https://haveibeenpwned.com/api/v3/breaches');
    assert.equal(url.searchParams.get('Domain'), 'example.net');
    assert.equal(new Headers(options.headers).has('hibp-api-key'), false);
    return json([{ Name: 'Example', Title: 'Example website', Domain: 'example.net',
      BreachDate: '2024-06-01', DataClasses: ['Email addresses'], Description: '<b>Raw HTML</b>' }]);
  });
  assert.deepEqual(history, { status: 'checked', results: [{ title: 'Example website',
    date: '2024-06-01', categories: ['Email addresses'], url: 'https://haveibeenpwned.com/Breach/Example' }] });
  const invalid = await server.checkWebsiteBreaches('me@example.net', () => assert.fail('No request expected'));
  assert.equal(invalid.status, 'invalid');
  assert.equal((await server.checkWebsiteBreaches('example.net', async () => json([]))).status, 'checked');
  assert.equal((await server.checkWebsiteBreaches('example.net', async () => json({}, 429))).status, 'limited');
});

test('username scan manifest assigns every automatic check to a stable source and batch', () => {
  const { primary, extended } = server.usernameMapSources();
  assert.equal(primary.find(site => site.name === 'GitHub').category, 'coding');
  assert.equal(primary.filter(site => site.name === 'Instagram').length, 1);
  assert.equal(extended.length, connections.usernameScanInfo().extra);
  assert.ok([...primary, ...extended].every(site => site.name && site.category));
  assert.equal(new Set([...primary, ...extended].map(site => site.name)).size, primary.length + extended.length);
});

test('email registration checks distinguish an address in use, available, and inconclusive', async () => {
  const email = 'test+tag@example.net';
  const checks = (spotify, x) => connections.emailRegistrationChecks(email, async (input, options) => {
    const url = new URL(input);
    assert.equal(url.searchParams.get('email'), email);
    assert.equal(options.method, undefined);
    assert.equal(options.redirect, 'manual');
    if (url.hostname === 'spclient.wg.spotify.com') {
      assert.equal(url.searchParams.get('validate'), '1');
      return spotify;
    }
    assert.equal(url.hostname, 'api.twitter.com');
    return x;
  });
  assert.deepEqual(await checks(json({ status: 20 }), json({ valid: true, taken: false })), [
    { source: 'Spotify', status: 'registered' }, { source: 'X', status: 'available' },
  ]);
  assert.deepEqual(await checks(json({ status: 1 }), json({ valid: false, taken: true })), [
    { source: 'Spotify', status: 'available' }, { source: 'X', status: 'registered' },
  ]);
  assert.deepEqual(await checks(json({ status: 20 }, 429), json({ valid: false, taken: false })), [
    { source: 'Spotify', status: 'limited' }, { source: 'X', status: 'unavailable' },
  ]);
});

test('free email sources return validated evidence links and send no authorization', async () => {
  const [launchpad, openPgp] = await connections.publicEmailEvidence('test+work@example.net', async (input, options) => {
    const url = new URL(input);
    assert.equal(new Headers(options.headers).has('authorization'), false);
    if (url.hostname === 'api.launchpad.net') {
      assert.equal(url.searchParams.get('ws.op'), 'getByEmail');
      assert.equal(url.searchParams.get('email'), 'test+work@example.net');
      return json({ name: 'dev-person', display_name: 'Example Developer', web_link: 'https://launchpad.net/~dev-person', is_team: false });
    }
    assert.equal(url.href, 'https://keys.openpgp.org/vks/v1/by-email/test%2Bwork%40example.net');
    return new Response('-----BEGIN PGP PUBLIC KEY BLOCK-----\nfixture', { headers: { 'Content-Type': 'application/pgp-keys' } });
  });
  assert.equal(launchpad.status, 'checked');
  assert.equal(launchpad.links[0].url, 'https://launchpad.net/~dev-person');
  assert.equal(launchpad.links[0].pivot, 'dev-person');
  assert.equal(openPgp.status, 'checked');
  assert.equal(openPgp.links[0].pivot, null);
  assert.equal(JSON.stringify(openPgp).includes('fixture'), false);
});

test('free email sources keep no result, rate limits and unsafe responses distinct', async () => {
  const first = await connections.publicEmailEvidence('test@example.net', async input => new URL(input).hostname === 'api.launchpad.net'
    ? json(null)
    : new Response('', { status: 429 }));
  assert.deepEqual(first.map(report => report.status), ['missing', 'limited']);
  const second = await connections.publicEmailEvidence('test@example.net', async input => new URL(input).hostname === 'api.launchpad.net'
    ? json({ name: 'dev-person', is_team: false, web_link: 'https://example.net/~dev-person' })
    : new Response('<title>Blocked</title>', { headers: { 'Content-Type': 'text/html' } }));
  assert.deepEqual(second.map(report => [report.status, report.links.length]), [['unavailable', 0], ['unavailable', 0]]);
});
const rule = {
  name: 'Test platform',
  uri_check: 'https://example.com/users/{account}',
  e_code: 200,
  e_string: 'profile-marker',
  m_code: 200,
  m_string: 'missing-marker',
};

test('username API results distinguish exact handles, empty results, and access failures', async () => {
  const results = await checkUsername('kit', async url => {
    switch (new URL(url).hostname) {
      case 'api.github.com': return json({ login: 'Kit' });
      case 'gitlab.com': return json([]);
      case 'dev.to': return json({ username: 'not-kit' });
      case 'hacker-news.firebaseio.com': return json({ id: 'Kit' });
      case 'users.roblox.com': return json({ data: [{ id: 42, name: 'kit' }] });
      case 'public.api.bsky.app': return json({ error: 'ProfileNotFound' }, 400);
      default: return new Response('', { status: 429 });
    }
  });
  const bySource = Object.fromEntries(results.map(result => [result.source, result]));
  assert.equal(bySource.GitHub.status, 'found');
  assert.match(bySource.GitHub.detail, /@Kit/);
  assert.ok(Date.parse(bySource.GitHub.checkedAt));
  assert.equal(bySource.GitLab.status, 'missing');
  assert.equal(bySource['DEV Community'].status, 'unavailable');
  assert.equal(bySource['Hacker News'].status, 'unavailable');
  assert.equal(bySource.Roblox.url, 'https://www.roblox.com/users/42/profile');
  assert.equal(bySource.Bluesky.status, 'missing');
  assert.match(bySource.Lichess.detail, /rate-limited/);
  assert.equal(bySource.Discord.status, 'manual');
});

test('HTML checks require exact profile evidence and distinguish missing and blocked pages', async () => {
  const cases = [
    ['profile-marker', 'candidate'],
    ['<link href="/home" rel="canonical">profile-marker {"username":"kit"}', 'candidate'],
    ['<link href="/users/kit/" rel="canonical">profile-marker {"username":"kit"}', 'found'],
    ['<link href="/users/kit/" rel="canonical">profile-marker {"username":"kitcat"}', 'candidate'],
    ['missing-marker', 'missing'],
    ['missing-marker profile-marker', 'unavailable'],
    ['<title>Just a moment...</title>profile-marker', 'unavailable'],
  ];
  for (const [body, expected] of cases) {
    const [result] = await checkPublicPages('kit', async () => new Response(body), [rule]);
    assert.equal(result.status, expected, body);
  }
  const [rateLimited] = await checkPublicPages('kit', async () => new Response('', { status: 429 }), [rule]);
  assert.equal(rateLimited.status, 'unavailable');
});

test('JSON profile checks reject handles nested under unrelated records', async () => {
  const request = async () => json({ marker: 'profile-marker', recommended: { username: 'kit' } });
  const [result] = await checkPublicPages('kit', request, [rule]);
  assert.equal(result.status, 'candidate');
});

test('Instagram checks public metadata without credentials and reject login or challenge pages', async () => {
  const cases = [
    [() => new Response("<meta content=\"Kit's page (@kit) • Instagram\" property='og:title'>"), 'found', /exact username/],
    [() => new Response('<title>Kit (@kitcat) • Instagram</title>'), 'unavailable', /enough information/],
    [() => new Response('<title>Kit (@kit) • Instagram</title><form action="/accounts/login/">'), 'unavailable', /sign-in/],
    [() => new Response('', { status: 302, headers: { Location: '/accounts/login/?next=/kit/' } }), 'unavailable', /sign-in/],
    [() => new Response('', { status: 404 }), 'unavailable', /HTTP 404/],
    [() => new Response('', { status: 429 }), 'unavailable', /rate-limited/],
  ];
  for (const [response, expected, detail] of cases) {
    const result = await socialProfile('instagram', 'kit', async (url, options) => {
      assert.equal(url, 'https://www.instagram.com/kit/');
      assert.equal(options.credentials, 'omit');
      assert.equal(options.headers.Cookie, undefined);
      assert.equal(options.redirect, 'manual');
      return response();
    });
    assert.equal(result.status, expected);
    assert.match(result.detail, detail);
  }
});

test('TikTok distinguishes an exact creator profile from an inconclusive embed failure', async () => {
  const found = await socialProfile('tiktok', 'kit', async () => json({ author_url: 'https://www.tiktok.com/@kit' }));
  const unknown = await socialProfile('tiktok', 'kit', async () => new Response('', { status: 404 }));
  assert.equal(found.status, 'found');
  assert.equal(unknown.status, 'unavailable');
});

test('GitHub links keep their public source URL when another source fails', async () => {
  const report = await githubConnections('kit', async url => url.endsWith('/social_accounts')
    ? new Response('', { status: 429 })
    : json({ blog: 'https://www.instagram.com/kit/' }));
  assert.equal(report.status, 'partial');
  assert.equal(report.links[0].url, 'https://www.instagram.com/kit/');
  assert.equal(report.links[0].evidence, 'https://github.com/kit');
});

test('GitHub profile evidence includes comparison details and only a usable public email from the exact handle', async () => {
  const lookup = profile => githubConnections('kit', async url => url.endsWith('/social_accounts') ? json([]) : json(profile));
  const profile = { login: 'Kit', name: 'Example Developer', bio: 'Example bio', created_at: '2018-02-03T00:00:00Z' };
  const report = await lookup({ ...profile, email: 'kit@example.net' });
  assert.deepEqual(report.githubProfile, {
    url: 'https://github.com/kit', name: 'Example Developer', bio: 'Example bio', joined: '2018-02-03', email: 'kit@example.net',
  });
  assert.equal((await lookup({ ...profile, email: '123+kit@users.noreply.github.com' })).githubProfile.email, null);
  assert.equal((await lookup({ ...profile, email: null })).githubProfile.email, null);
  assert.equal((await lookup({ ...profile, login: 'different', email: 'kit@example.net' })).githubProfile, undefined);
});

test('breach checks distinguish no records, no access, and rate limits', async () => {
  assert.equal((await checkEmail('test@example.com', null)).status, 'manual');
  for (const [code, expected] of [[404, 'checked'], [403, 'credentials'], [429, 'limited']]) {
    assert.deepEqual(await checkEmail('test@example.com', 'fixture-key', async () => new Response('', { status: code })),
      { status: expected, results: [] });
  }
});

test('public Gravatar lookup sends the email hash and surfaces published links', async () => {
  const result = await gravatarConnections('Test@Example.com', async (url, options) => {
    assert.match(url, /^https:\/\/gravatar\.com\/[a-f0-9]{64}\.json$/);
    assert.equal(options.headers.Authorization, undefined);
    return json({ entry: [{
      profileUrl: 'https://gravatar.com/test-profile',
      accounts: [{ url: 'https://github.com/kit', verified: 'true' }],
      urls: [{ url: 'https://example.org/' }],
    }] });
  });
  assert.equal(result.status, 'checked');
  assert.equal(result.links.length, 3);
  assert.equal(result.links[1].evidence, 'https://gravatar.com/test-profile');
  assert.match(result.links[1].detail, /verified by Gravatar/);
});

test('authenticated Gravatar hides links marked private', async () => {
  const result = await gravatarConnections('test@example.com', async (url, options) => {
    assert.match(url, /^https:\/\/api\.gravatar\.com\/v3\/profiles\/[a-f0-9]{64}$/);
    assert.equal(options.headers.Authorization, 'Bearer example-key');
    return json({
      profile_url: 'https://gravatar.com/test-profile',
      verified_accounts: [{ url: 'https://github.com/kit', is_hidden: true }],
    });
  }, 'example-key');
  assert.equal(result.links.length, 1);
});

test('GitHub profile search verifies exact emails and flags withheld fields', async () => {
  const request = async url => {
    const path = new URL(url).pathname;
    if (path === '/search/users') return json({ items: [{ login: 'kit' }, { login: 'other' }], total_count: 2 });
    return path.endsWith('/kit') ? json({ login: 'kit', email: 'Test@Example.com' }) : json({ login: 'other', email: null });
  };
  const result = await githubEmailConnections('test@example.com', request);
  assert.equal(result.status, 'partial');
  assert.deepEqual(result.links.map(item => item.url), ['https://github.com/kit']);
});

test('GitHub commits keep exact public author-email matches with an account and evidence', async () => {
  const evidence = 'https://github.com/kit/project/commit/' + 'a'.repeat(40);
  const matches = await githubCommitConnections('test@example.com', async url => {
    assert.equal(new URL(url).searchParams.get('q'), 'author-email:test@example.com');
    return json({ items: [
      { commit: { author: { email: 'test@example.com' } }, author: { login: 'kit' }, html_url: evidence },
      { commit: { author: { email: 'someone-else@example.com' } }, author: { login: 'other' }, html_url: evidence },
      { commit: { author: { email: 'test@example.com' } }, author: null, html_url: evidence },
    ] });
  });
  assert.equal(matches.links.length, 1);
  assert.equal(matches.links[0].url, 'https://github.com/kit');
  assert.equal(matches.links[0].evidence, evidence);
  assert.equal(matches.unlinked, 1);
  const limited = await githubCommitConnections('test@example.com', async () => new Response('', { status: 429 }));
  assert.equal(limited.status, 'unavailable');
  assert.match(limited.detail, /rate-limited/);
});
async function withLookupServer(upstream, run, options = {}) {
  const app = server.createApp({ request: upstream, ...options });
  await new Promise(resolve => app.listen(0, '127.0.0.1', resolve));
  const base = `http://127.0.0.1:${app.address().port}`;
  const request = (path, input) => new Promise((resolve, reject) => {
    const outgoing = httpRequest(base + path, {
      method: input ? 'POST' : 'GET',
      headers: { Host: '127.0.0.1:4177', Origin: 'http://127.0.0.1:4177', 'Content-Type': 'application/json' },
      signal: AbortSignal.timeout(2000),
    }, incoming => resolve(new Response(Readable.toWeb(incoming), {
      status: incoming.statusCode, headers: incoming.headers,
    })));
    outgoing.on('error', reject);
    outgoing.end(input && JSON.stringify(input));
  });
  try {
    await run(request);
  } finally {
    app.closeAllConnections();
    await new Promise(resolve => app.close(resolve));
  }
}

test('username stream sends a confirmed hit before another check in the same batch finishes', async () => {
  const miss = Promise.withResolvers();
  try {
    await withLookupServer(async url => new URL(url).hostname === 'api.github.com' ? json({ login: 'kit' }) : miss.promise, async request => {
      const settings = await (await request('/api/settings')).json();
      const { checkIds, batchSize } = settings.usernameStream ?? {};
      assert.equal(batchSize, 6);
      assert.ok(checkIds.length > 500);
      assert.equal(new Set(checkIds).size, checkIds.length);
      assert.equal(checkIds.includes('discord'), false);
      const response = await request('/api/lookup', { mode: 'username-stream', value: 'kit', offset: 0, checkIds: ['github', 'gitlab'] });
      assert.match(response.headers.get('content-type'), /application\/x-ndjson/);
      const reader = response.body.getReader();
      const first = new TextDecoder().decode((await reader.read()).value);
      assert.ok(first.endsWith('\n'));
      const hit = JSON.parse(first);
      assert.equal(hit.checkId, 'github');
      assert.equal(hit.result.status, 'found');
      miss.resolve(json([]));
      const second = JSON.parse(new TextDecoder().decode((await reader.read()).value));
      assert.equal(second.checkId, 'gitlab');
      assert.equal(second.result.status, 'missing');
      assert.equal((await reader.read()).done, true);
    });
  } finally {
    miss.resolve(json([]));
  }
});

test('username stream rejects invalid handles, offsets and retry IDs before contacting sources', async () => {
  let calls = 0;
  await withLookupServer(async () => { calls++; return json(null); }, async request => {
    for (const patch of [{ value: 'a/b' }, { offset: 6000 }, { offset: 1 },
      { checkIds: ['github', 'github'] }, { checkIds: ['discord'] }, { checkIds: [] }]) {
      const response = await request('/api/lookup', { mode: 'username-stream', value: 'kit', offset: 0, ...patch });
      assert.equal(response.status, 400);
    }
    assert.equal(calls, 0);
  });
});

test('the username sidebar manifest includes a category for every check', async () => {
  await withLookupServer(async () => json(null), async request => {
    const { usernameStream: { checkIds, checkCategories } } = await (await request('/api/settings')).json();
    assert.deepEqual(Object.keys(checkCategories).sort(), [...checkIds].sort());
    assert.equal(checkCategories.github, 'coding');
    assert.equal(checkCategories.youtube, 'video');
    assert.ok(Object.values(checkCategories).includes('gaming'));
    assert.ok(Object.values(checkCategories).includes('misc'));
  });
});

test('an exact GitLab match includes its public avatar when the host is supported', async () => {
  await withLookupServer(async () => json([{ username: 'kit', avatar_url: 'https://gitlab.com/uploads/-/system/user/avatar/1/avatar.png' }]), async request => {
    const response = await request('/api/lookup', { mode: 'username-stream', value: 'kit', offset: 0, checkIds: ['gitlab'] });
    const { result } = JSON.parse(await response.text());
    assert.equal(result.status, 'found');
    assert.equal(result.profile.avatar, 'https://gitlab.com/uploads/-/system/user/avatar/1/avatar.png');
  });
});

test('username stream counts a source timeout as unavailable and closes the batch', async () => {
  await withLookupServer(async (url, { signal }) => {
    if (new URL(url).hostname === 'api.github.com') return json({ login: 'kit' });
    return new Promise((_, reject) => signal.addEventListener('abort', () => reject(signal.reason), { once: true }));
  }, async request => {
    const response = await request('/api/lookup', { mode: 'username-stream', value: 'kit', offset: 0, checkIds: ['github', 'gitlab'] });
    assert.equal(response.status, 200);
    const entries = (await response.text()).trim().split('\n').map(line => JSON.parse(line));
    assert.deepEqual(entries.map(({ result }) => result.status), ['found', 'unavailable']);
    assert.match(entries[1].result.detail, /timed out/i);
  }, { timeoutMs: 35 });
});

test('live scan retries only unresolved checks and counts each source once', async () => {
  const { scanUsername } = await import('../engine/username-scan.mjs');
  const confirmed = { checkId: 'fast', result: { source: 'Fast', status: 'found' } };
  const completed = [];
  const requests = [];
  const encode = line => new TextEncoder().encode(line);
  const line = item => JSON.stringify(item) + '\n';
  const response = (chunks, drops = false) => new Response(new ReadableStream({
    pull(controller) {
      if (chunks.length) controller.enqueue(encode(chunks.shift()));
      else if (drops) controller.error(new Error('Connection dropped'));
      else controller.close();
    },
  }));
  const manifest = { batchSize: 2, checkIds: ['fast', 'slow', 'other'] };
  await scanUsername('kit', manifest, {
    signal: new AbortController().signal,
    onOutcome: entry => completed.push([entry.checkId, entry.result.status]),
    requestBatch: input => {
      requests.push(input);
      if (input.offset === 2) return response([line({ checkId: 'other', result: { source: 'Other', status: 'missing' } })]);
      if (input.checkIds) return response([line(confirmed)], true);
      const data = line(confirmed);
      return response([data.slice(0, 19), data.slice(19), data], true);
    },
  });
  assert.deepEqual(requests.map(({ offset, checkIds }) => [offset, checkIds]), [
    [0, undefined], [2, undefined], [0, ['slow']],
  ]);
  assert.deepEqual(completed.sort(), [['fast', 'found'], ['other', 'missing'], ['slow', 'unavailable']]);
});

test('canceling a live scan discards outcomes buffered by the previous search', async () => {
  const { scanUsername } = await import('../engine/username-scan.mjs');
  const controller = new AbortController();
  await scanUsername('kit', { batchSize: 6, checkIds: ['github'] }, {
    signal: controller.signal,
    requestBatch: async () => {
      controller.abort();
      return new Response(JSON.stringify({ checkId: 'github', result: { source: 'GitHub', status: 'found' } }) + '\n');
    },
    onOutcome: () => assert.fail('Canceled search published a result'),
  });
});

test('GitHub keeps zero stats and the exact join date from the confirming response', async () => {
  const results = await checkUsername('kit', async url => new URL(url).hostname === 'api.github.com'
    ? json({
      login: 'Kit', id: 42, name: 'Example Developer', avatar_url: 'https://avatars.githubusercontent.com/u/42?v=4',
      followers: 7, following: 0, public_repos: 2, public_gists: 0, created_at: '2018-02-03T04:05:06Z',
    }) : json({}, 404));
  assert.deepEqual(results[0].profile, {
    handle: 'Kit', name: 'Example Developer', avatar: 'https://avatars.githubusercontent.com/u/42?v=4',
    userId: '42', joined: '2018-02-03', stats: { followers: 7, following: 0, repositories: 2, gists: 0 },
  });
});

test('the priority scan reads public Instagram, YouTube and X metadata for the exact account', async () => {
  const instagram = '<meta property="og:title" content="Kit (&#064;kit) • Instagram photos and videos">' +
    '<meta property="og:description" content="1.2K Followers, 0 Following, 21 Posts - See photos">' +
    '<meta property="og:image" content="https://scontent.cdninstagram.com/avatar.jpg?a=1&amp;b=2">' +
    '<meta property="og:url" content="https://www.instagram.com/kit/">' +
    '<script type="application/json">{"page_id":"profilePage_112","profile_id":"112","sub_path":"posts"}</script>';
  const youtube = '<script>var ytInitialData = ' + JSON.stringify({
    metadata: { channelMetadataRenderer: {
      title: 'Kit', ownerUrls: ['http://www.youtube.com/@Kit'], externalId: 'UCabCDefghijklMnopQrsT12',
      avatar: { thumbnails: [{ url: 'https://yt3.googleusercontent.com/avatar' }] },
    } },
    header: { pageHeaderRenderer: { content: { pageHeaderViewModel: {
      metadata: { contentMetadataViewModel: { metadataRows: [{ metadataParts: [
        { text: { content: '@Kit' } }, { text: { content: '15.1M subscribers' } }, { text: { content: '0 videos' } },
      ] }] } },
      banner: { imageBannerViewModel: { image: { sources: [{ url: 'https://yt3.googleusercontent.com/banner' }] } } },
    } } } },
  }) + ';</script>';
  const x = '<link rel="canonical" href="https://x.com/Kit"><meta property="og:type" content="profile">' +
    '<meta property="og:title" content="Kit Name (@Kit) on X"><meta property="og:image" content="https://pbs.twimg.com/profile_images/12/avatar.jpg">' +
    '<link rel="preload" as="image" href="https://pbs.twimg.com/profile_banners/42/123456/1500x500">' +
    '<div>19.5K posts</div><a href="/Kit/following"><span>0</span> <span>Following</span></a>' +
    '<a href="/Kit/about">Joined December 2007</a>';
  const pages = new Map([
    ['www.instagram.com', instagram], ['www.youtube.com', youtube], ['x.com', x],
  ]);
  await withLookupServer(async url => new Response(pages.get(new URL(url).hostname) ?? '', {
    status: pages.has(new URL(url).hostname) ? 200 : 404,
  }), async request => {
    const { checkIds, batchSize } = (await (await request('/api/settings')).json()).usernameStream;
    const results = {};
    for (const checkId of ['instagram', 'youtube', 'x']) {
      assert.ok(checkIds.includes(checkId));
      const response = await request('/api/lookup', {
        mode: 'username-stream', value: 'kit', checkIds: [checkId],
        offset: Math.floor(checkIds.indexOf(checkId) / batchSize) * batchSize,
      });
      const { result } = JSON.parse(await response.text());
      assert.equal(result.status, 'found');
      results[checkId] = result.profile;
    }
    assert.equal(results.instagram.avatar, 'https://scontent.cdninstagram.com/avatar.jpg?a=1&b=2');
    assert.deepEqual(results.instagram.stats, { followers: '1.2K', following: 0, posts: 21 });
    assert.equal(results.instagram.banner, undefined);
    assert.equal(results.instagram.userId, '112');
    assert.equal(results.youtube.banner, 'https://yt3.googleusercontent.com/banner');
    assert.deepEqual(results.youtube.stats, { subscribers: '15.1M', videos: 0 });
    assert.equal(results.x.banner, 'https://pbs.twimg.com/profile_banners/42/123456/1500x500');
    assert.equal(results.x.userId, '42');
    assert.equal(results.x.joined, undefined);
    assert.equal(results.x.joinedMonth, '2007-12');
    assert.deepEqual(results.x.stats, { following: 0, posts: '19.5K' });
  });
});

test('optional TikTok details require the exact profile and keep zero stats', async () => {
  const script = user => '<script type="application/json" id="__FRONTITY_CONNECT_STATE__">' + JSON.stringify({
    source: { data: { '/embed/@kit': { userInfo: {
      uniqueId: user, code: 200, id: '9012345678901234567', nickname: '<Kit>', avatarThumbUrl: 'https://example.net/avatar',
      followerCount: 3, followingCount: 0, heartCount: 13, videoCount: 2,
    } } } },
  }) + '</script>';
  for (const user of ['kit', 'other']) {
    await withLookupServer(async url => {
      assert.equal(url, 'https://www.tiktok.com/embed/@kit');
      return new Response(script(user));
    }, async request => {
      const response = await request('/api/lookup', { mode: 'username-profile', value: 'kit', checkId: 'tiktok' });
      assert.equal(response.status, 200);
      const { profile } = await response.json();
      if (user === 'other') {
        assert.equal(profile, null);
        return;
      }
      assert.equal(profile.name, '<Kit>');
      assert.equal(profile.avatar, undefined);
      assert.equal(profile.userId, '9012345678901234567');
      assert.deepEqual(profile.stats, { followers: 3, following: 0, posts: 2, likes: 13 });
    });
  }
});

test('Bluesky keeps its public banner and stats from the verified actor response', async () => {
  const results = await checkUsername('kit', async url => new URL(url).hostname === 'public.api.bsky.app'
    ? json({
      handle: 'kit.bsky.social', displayName: 'Kit', did: 'did:plc:abcd1234', createdAt: '2022-03-06T00:00:00Z',
      avatar: 'https://cdn.bsky.app/img/avatar/plain/kit', banner: 'https://cdn.bsky.app/img/banner/plain/kit',
      followersCount: 5, followsCount: 0, postsCount: 9,
    }) : json({}, 404));
  const item = results.find(item => item.source === 'Bluesky');
  assert.equal(item.status, 'found');
  assert.equal(item.profile.banner, 'https://cdn.bsky.app/img/banner/plain/kit');
  assert.equal(item.profile.userId, 'did:plc:abcd1234');
  assert.deepEqual(item.profile.stats, { followers: 5, following: 0, posts: 9 });
});

test('TikTok profile details retry a transient failure and retain a public avatar', async () => {
  let attempts = 0;
  const avatar = 'https://p16-common-sign.tiktokcdn.com/profile-avatar.jpeg';
  const page = '<script id="__FRONTITY_CONNECT_STATE__" type="application/json">' + JSON.stringify({
    source: { data: { '/embed/@kit': { userInfo: { code: 200, uniqueId: 'kit', nickname: 'Kit', avatarThumbUrl: avatar } } } },
  }) + '</script>';
  const profile = await connections.usernameProfileDetails('tiktok', 'kit', async () => {
    if (++attempts === 1) return new Response('', { status: 503 });
    return new Response(page);
  });
  assert.equal(profile?.avatar, avatar);
  assert.equal(attempts, 2);
});
