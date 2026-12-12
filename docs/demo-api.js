// Interactive static preview layer for GitHub Pages.
// When Ghostcheck runs locally via `node source/server.mjs`, this file is not loaded
// and all requests hit the real local Node OSINT engine directly.
(() => {
  const realFetch = window.fetch.bind(window);

  const demoChecks = [
    { id: 'github', name: 'GitHub', cat: 'Developer', hit: true, url: u => `https://github.com/${u}`, stats: { Repositories: '14', Followers: '42' }, joined: '2023-09-14', detail: 'Public developer profile matched (simulated preview).' },
    { id: 'gitlab', name: 'GitLab', cat: 'Developer', hit: true, url: u => `https://gitlab.com/${u}`, stats: { Projects: '5' }, joined: '2024-02-03', detail: 'Public profile matched (simulated preview).' },
    { id: 'dev-to', name: 'DEV Community', cat: 'Developer', hit: true, url: u => `https://dev.to/${u}`, stats: { Posts: '3' }, joined: '2024-06-19', detail: 'Public author profile matched (simulated preview).' },
    { id: 'hacker-news', name: 'Hacker News', cat: 'Developer', hit: true, url: u => `https://news.ycombinator.com/user?id=${u}`, stats: { Karma: '184' }, joined: '2023-11-28', detail: 'Public user record matched (simulated preview).' },
    { id: 'npm', name: 'npm', cat: 'Developer', hit: false },
    { id: 'pypi', name: 'PyPI', cat: 'Developer', hit: false },
    { id: 'replit', name: 'Replit', cat: 'Developer', hit: false },
    { id: 'codepen', name: 'CodePen', cat: 'Developer', hit: 'candidate', url: u => `https://codepen.io/${u}`, detail: 'Possible handle match — verify directly on platform.' },
    { id: 'kaggle', name: 'Kaggle', cat: 'Developer', hit: false },
    { id: 'dockerhub', name: 'Docker Hub', cat: 'Developer', hit: false },
    { id: 'huggingface', name: 'Hugging Face', cat: 'Developer', hit: true, url: u => `https://huggingface.co/${u}`, stats: { Models: '2' }, joined: '2025-01-11', detail: 'Public profile matched (simulated preview).' },
    { id: 'bitbucket', name: 'Bitbucket', cat: 'Developer', hit: false },

    { id: 'reddit', name: 'Reddit', cat: 'Social', hit: true, url: u => `https://www.reddit.com/user/${u}`, stats: { Karma: '1,240' }, joined: '2022-04-08', detail: 'Public profile metadata matched (simulated preview).' },
    { id: 'bluesky', name: 'Bluesky', cat: 'Social', hit: true, url: u => `https://bsky.app/profile/${u}.bsky.social`, stats: { Followers: '89', Posts: '34' }, joined: '2024-10-21', detail: 'Public actor record matched (simulated preview).' },
    { id: 'youtube', name: 'YouTube', cat: 'Social', hit: true, url: u => `https://www.youtube.com/@${u}`, stats: { Subscribers: '310' }, joined: '2021-08-15', detail: 'Public channel handle matched (simulated preview).' },
    { id: 'instagram', name: 'Instagram', cat: 'Social', hit: 'unavailable', detail: 'Rate-limited in browser preview — run locally for live check.' },
    { id: 'tiktok', name: 'TikTok', cat: 'Social', hit: false },
    { id: 'x', name: 'X', cat: 'Social', hit: 'unavailable', detail: 'Requires local server check.' },
    { id: 'mastodon', name: 'Mastodon', cat: 'Social', hit: false },
    { id: 'pinterest', name: 'Pinterest', cat: 'Social', hit: false },
    { id: 'medium', name: 'Medium', cat: 'Social', hit: false },
    { id: 'substack', name: 'Substack', cat: 'Social', hit: false },
    { id: 'threads', name: 'Threads', cat: 'Social', hit: false },
    { id: 'tumblr', name: 'Tumblr', cat: 'Social', hit: false },

    { id: 'steam', name: 'Steam', cat: 'Gaming', hit: true, url: u => `https://steamcommunity.com/id/${u}`, joined: '2020-12-02', detail: 'Public community ID matched (simulated preview).' },
    { id: 'twitch', name: 'Twitch', cat: 'Gaming', hit: true, url: u => `https://www.twitch.tv/${u}`, stats: { Followers: '64' }, detail: 'Public channel matched (simulated preview).' },
    { id: 'lichess', name: 'Lichess', cat: 'Gaming', hit: true, url: u => `https://lichess.org/@/${u}`, stats: { Games: '215' }, joined: '2023-03-17', detail: 'Public player profile matched (simulated preview).' },
    { id: 'chess-com', name: 'Chess.com', cat: 'Gaming', hit: false },
    { id: 'itch-io', name: 'itch.io', cat: 'Gaming', hit: true, url: u => `https://${u}.itch.io`, detail: 'Public creator page matched (simulated preview).' },
    { id: 'roblox', name: 'Roblox', cat: 'Gaming', hit: false },
    { id: 'osu', name: 'osu!', cat: 'Gaming', hit: false },
    { id: 'speedrun', name: 'Speedrun.com', cat: 'Gaming', hit: false },
    { id: 'minecraft', name: 'NameMC', cat: 'Gaming', hit: false },
    { id: 'backloggd', name: 'Backloggd', cat: 'Gaming', hit: false },
    { id: 'anilist', name: 'AniList', cat: 'Gaming', hit: false },
    { id: 'myanimelist', name: 'MyAnimeList', cat: 'Gaming', hit: false },
  ];

  const batchSize = 12;
  const settingsPayload = {
    emailApi: false,
    sources: ['GitHub', 'GitLab', 'DEV Community', 'Hacker News'],
    usernameScan: { total: demoChecks.length, extra: 0, batchSize },
    usernameMap: demoChecks.map(c => ({ id: c.id, name: c.name, category: c.cat })),
    usernameStream: {
      batchSize,
      checkIds: demoChecks.map(c => c.id),
      checkNames: Object.fromEntries(demoChecks.map(c => [c.id, c.name])),
      checkCategories: Object.fromEntries(demoChecks.map(c => [c.id, c.cat])),
    },
  };

  function jsonResponse(data, status = 200) {
    return new Response(JSON.stringify(data), {
      status,
      headers: { 'Content-Type': 'application/json; charset=utf-8' },
    });
  }

  function streamBatch(value, offset, checkIds, signal) {
    const slice = demoChecks.slice(offset, offset + batchSize);
    const selected = checkIds ? slice.filter(c => checkIds.includes(c.id)) : slice;
    const encoder = new TextEncoder();
    const stream = new ReadableStream({
      async start(controller) {
        await Promise.all(selected.map(async item => {
          const delay = 120 + Math.floor(Math.random() * 650);
          await new Promise(resolve => setTimeout(resolve, delay));
          if (signal?.aborted) return;
          const status = item.hit === true ? 'found' : item.hit === 'candidate' ? 'candidate' : item.hit === 'unavailable' ? 'unavailable' : 'missing';
          const result = {
            source: item.name,
            status,
            detail: item.detail || (status === 'missing' ? 'No public profile returned.' : 'Preview check completed.'),
            ...(item.url ? { url: item.url(value), sourceUrl: item.url(value) } : {}),
            ...(status === 'found' ? {
              profile: {
                name: value.replace(/^@+/, ''),
                handle: value.replace(/^@+/, ''),
                ...(item.joined ? { createdAt: item.joined } : {}),
                ...(item.stats ? { stats: Object.entries(item.stats).map(([label, val]) => ({ label, value: val })) } : {}),
              },
            } : {}),
          };
          controller.enqueue(encoder.encode(JSON.stringify({ checkId: item.id, result }) + '\n'));
        }));
        if (!signal?.aborted) controller.close();
      },
    });
    return new Response(stream, {
      status: 200,
      headers: { 'Content-Type': 'application/x-ndjson; charset=utf-8' },
    });
  }

  window.fetch = async (resource, init = {}) => {
    const url = typeof resource === 'string' ? resource : resource?.url || '';
    if (url === '/api/settings' || url.endsWith('/api/settings')) {
      return jsonResponse(settingsPayload);
    }
    if (url === '/api/lookup' || url.endsWith('/api/lookup')) {
      const input = JSON.parse(init.body || '{}');
      const value = String(input.value || 'demo').trim();
      if (input.mode === 'username-stream') {
        return streamBatch(value, input.offset || 0, input.checkIds, init.signal);
      }
      if (input.mode === 'breach-domain') {
        await new Promise(r => setTimeout(r, 300));
        return jsonResponse({
          status: 'checked',
          results: [
            { title: 'Sample Public Breach (Preview)', date: '2023-05-12', categories: ['Email addresses', 'Usernames'], url: 'https://haveibeenpwned.com/' },
          ],
        });
      }
      if (input.mode === 'email') {
        await new Promise(r => setTimeout(r, 350));
        const domain = value.split('@')[1] || 'example.com';
        return jsonResponse({
          status: 'manual',
          dns: { domain, status: 'found', hosts: [`mail.${domain}`] },
          registrations: [
            { source: 'Spotify (Preview)', status: 'registered' },
            { source: 'X (Preview)', status: 'available' },
          ],
          results: [],
        });
      }
      return jsonResponse({ status: 'checked', results: [] });
    }
    return realFetch(resource, init);
  };
})();
