import { emailInvestigation } from './investigation.mjs';
import { scanUsername } from './username-scan.mjs';

const byId = id => document.getElementById(id);
const form = byId('search');
const identifier = byId('identifier');
const consent = byId('consent');
const report = byId('report');
const results = byId('results');
const summary = byId('summary');
const exportButton = byId('export');
const printButton = byId('print-report');
const newSearch = byId('new-search');
const submit = byId('submit');
let emailApi = false;
let currentReport;
let activeLookup = 0;
let lookupController;
const scanScreen = byId('scan-screen');

const lookupTools = byId('lookup-tools');
const toolsSummary = lookupTools.querySelector('summary');
const wideLayout = matchMedia('(min-width: 1100px)');
lookupTools.open = wideLayout.matches;
wideLayout.addEventListener('change', event => { lookupTools.open = event.matches; });
lookupTools.addEventListener('click', event => {
  if (event.target.closest('a') && !wideLayout.matches) lookupTools.open = false;
});
lookupTools.addEventListener('keydown', event => {
  if (event.key !== 'Escape' || wideLayout.matches || !lookupTools.open) return;
  lookupTools.open = false;
  toolsSummary.focus();
});

const headlineMotion = byId('headline-motion');
const headline = headlineMotion.closest('.hero-copy');
headline.dataset.headlineMotion = 'playing';
headlineMotion.hidden = false;
headlineMotion.addEventListener('click', () => {
  const paused = headline.dataset.headlineMotion === 'paused';
  headline.dataset.headlineMotion = paused ? 'playing' : 'paused';
  headlineMotion.textContent = paused ? 'Pause' : 'Resume';
  headlineMotion.setAttribute('aria-label', headlineMotion.textContent + ' headline animation');
});

const sparkLayer = byId('homepage-sparks');
const sparkMotion = matchMedia('(hover: hover) and (pointer: fine) and (prefers-reduced-motion: no-preference)');
let lastSpark = -Infinity;
document.body.addEventListener('pointermove', event => {
  if (event.pointerType !== 'mouse' || !sparkMotion.matches || !report.hidden || event.timeStamp - lastSpark < 40) return;
  lastSpark = event.timeStamp;
  const direction = Math.random() * 360;
  for (let index = 0; index < 6; index++) {
    const ray = document.createElement('span');
    ray.className = 'homepage-spark';
    ray.style.left = event.clientX + 'px';
    ray.style.top = event.clientY + 'px';
    ray.style.setProperty('--spark-angle', (direction + index * 60 + Math.random() * 42) + 'deg');
    ray.style.setProperty('--spark-distance', (28 + Math.random() * 62) + 'px');
    ray.style.setProperty('--spark-length', (16 + Math.random() * 26) + 'px');
    ray.addEventListener('animationend', () => ray.remove(), { once: true });
    ray.addEventListener('animationcancel', () => ray.remove(), { once: true });
    sparkLayer.append(ray);
  }
}, { passive: true });

const resultSparks = byId('result-sparks');
for (let index = 0; index < 24; index++) {
  const spark = document.createElement('span');
  const column = index % 6;
  const row = Math.floor(index / 6);
  const streak = (column + row) % 3 === 0;
  spark.style.left = ((column + .15 + Math.random() * .7) / 6 * 100) + '%';
  spark.style.top = ((row + .15 + Math.random() * .7) / 4 * 100) + '%';
  spark.style.setProperty('--spark-length', (streak ? 35 + Math.random() * 55 : 2 + Math.random() * 6) + 'px');
  spark.style.setProperty('--spark-angle', (-28 + Math.random() * 55) + 'deg');
  spark.style.setProperty('--spark-cycle', (2.5 + Math.random() * 3) + 's');
  spark.style.setProperty('--spark-delay', (-Math.random() * 5.5) + 's');
  resultSparks.append(spark);
}
const cometLanes = [2, 8, 19, 72, 84, 97];
for (let index = 0; index < 18; index++) {
  const comet = document.createElement('span');
  comet.className = 'result-comet';
  comet.style.setProperty('--comet-lane', cometLanes[index % cometLanes.length] + '%');
  comet.style.top = (18 + Math.floor(index / cometLanes.length) * 34 + Math.random() * 12) + '%';
  comet.style.setProperty('--spark-length', (54 + Math.random() * 53) + 'px');
  comet.style.setProperty('--comet-angle', (-110 + Math.random() * 36) + 'deg');
  comet.style.setProperty('--spark-cycle', (2.6 + Math.random() * 1.5) + 's');
  comet.style.setProperty('--spark-delay', (-index * .37) + 's');
  resultSparks.append(comet);
}

function githubProfileHandle(value) {
  return value.trim().match(/^https?:\/\/(?:www\.)?github\.com\/([a-z\d][a-z\d-]{0,38})\/?(?:[?#].*)?$/i)?.[1];
}

function socialProfileInput(value) {
  const tiktok = value.trim().match(/^https?:\/\/(?:www\.|m\.)?tiktok\.com\/@([a-z\d_.]{1,30})\/?(?:[?#].*)?$/i);
  if (tiktok) return { platform: 'tiktok', label: 'TikTok', handle: tiktok[1] };
  const instagram = value.trim().match(/^https?:\/\/(?:www\.)?instagram\.com\/([a-z\d_.]{1,30})\/?(?:[?#].*)?$/i);
  if (instagram && !['accounts', 'explore', 'direct', 'reels', 'stories'].includes(instagram[1].toLowerCase())) {
    return { platform: 'instagram', label: 'Instagram', handle: instagram[1] };
  }
}

function mode() {
  if (socialProfileInput(identifier.value)) return 'social-profile';
  if (githubProfileHandle(identifier.value)) return 'github-profile';
  if (/^\d{17,20}$/.test(identifier.value.trim())) return 'discord';
  return identifier.value.includes('@') && !identifier.value.trim().startsWith('@') ? 'email' : 'username';
}

function updateInput() {
  const kind = mode();
  const email = kind === 'email';
  byId('kind').textContent = identifier.value.trim() ? { email: 'Email', username: 'Username', discord: 'Discord ID', 'github-profile': 'GitHub profile', 'social-profile': 'Social profile' }[kind] : 'Username';
  byId('kind').hidden = kind === 'username';
  byId('consent-line').hidden = !email || !emailApi;
  submit.setAttribute('aria-label', email ? 'Scan email' : 'Scan');
  byId('username-tool').classList.toggle('active-tool', !email);
  byId('email-tool').classList.toggle('active-tool', email);
  byId('hint').textContent = email
    ? 'Sends the address to Spotify, X, GitHub, Launchpad, and keys.openpgp.org, and a hash of it to Gravatar.'
    : 'Also accepts an email, a supported profile URL, or a Discord user ID.';
}

function openReport(kind, title, text, state = 'ready') {
  report.dataset.state = state;
  form.inert = state === 'waiting';
  report.classList.toggle('username-report', kind === 'Username lookup');
  report.hidden = false;
  byId('report-kind').textContent = kind;
  byId('report-title').textContent = title;
  summary.textContent = text;
  results.replaceChildren();
  byId('username-results').hidden = true;
  newSearch.hidden = kind !== 'Username lookup';
  exportButton.hidden = true;
  printButton.hidden = true;
  currentReport = null;
  if (!scanScreen.open && kind !== 'Username lookup') report.scrollIntoView({ block: 'nearest' });
}

function row(title, detail, link, positive = false, extra = [], parent = results) {
  const section = document.createElement('div');
  section.className = 'row';
  const description = document.createElement('div');
  const name = document.createElement('strong');
  name.textContent = title;
  const note = document.createElement('p');
  note.textContent = detail;
  if (positive) note.className = 'found';
  description.append(name, note);
  section.append(description);
  if (link) {
    const actions = document.createElement('div');
    actions.className = 'row-actions';
    for (const item of [link, ...extra]) {
      const action = document.createElement(item.url ? 'a' : 'button');
      action.textContent = item.label;
      if (item.url) {
        action.href = item.url;
        action.target = '_blank';
        action.rel = 'noreferrer';
      } else {
        action.type = 'button';
        action.className = 'secondary';
        action.addEventListener('click', item.run);
      }
      actions.append(action);
    }
    section.append(actions);
  }
  parent.append(section);
}

function profileKey(value) {
  const url = new URL(value);
  const host = url.hostname.replace(/^www\./, '');
  const path = url.pathname.replace(/\/$/, '');
  return host + (host === 'github.com' ? path.toLowerCase() : path) + url.search;
}

function showConnections(report, heading = 'Account connections', graphView = false) {
  if (!report || report.status === 'skipped') return;
  const title = document.createElement('h3');
  title.className = 'result-group';
  title.textContent = heading;
  results.append(title);
  const profile = report.githubProfile;
  if (profile) {
    const comparisonDetails = [profile.name, profile.joined && `Joined ${profile.joined}`, profile.bio].filter(Boolean);
    row('GitHub profile details', comparisonDetails.join(' · ') || 'GitHub returned the profile with no name, bio, or join date.',
      { label: 'View profile ↗', url: profile.url });
    if (profile.email) {
      row('Email published on GitHub', profile.email, { label: 'Use email in search', run: () => {
        identifier.value = profile.email;
        identifier.dispatchEvent(new Event('input'));
        identifier.focus();
      } });
    }
  }
  if (!report.links.length) {
    const detail = {
      missing: 'Gravatar returned no public profile for this email.',
      'profile-missing': 'GitHub did not return a public profile for this username.',
      checked: 'No linked accounts or websites were published on the checked profile.',
      partial: 'No published links were found on the profiles that responded.',
      unavailable: 'The profile source could not be checked.',
    }[report.status];
    row('Published links', report.detail ?? detail);
    return;
  }
  const outgoing = new Map();
  const shown = new Set();
  if (graphView) {
    for (const item of report.links) {
      outgoing.set(JSON.stringify([profileKey(item.evidence), profileKey(item.url)]), item);
    }
  }
  if (report.status === 'partial') row('Partial coverage', 'Some profile sources could not be fully checked.');
  for (const item of report.links) {
    const actions = [{ label: 'View evidence ↗', url: item.evidence }];
    if (!graphView && item.pivot && githubProfileHandle(item.url)) {
      actions.push({ label: 'Inspect GitHub profile', run: () => {
        identifier.value = item.url;
        identifier.dispatchEvent(new Event('input'));
        form.requestSubmit();
      } });
    }
    if (item.pivot && item.pivot.toLowerCase() !== identifier.value.trim().replace(/^@/, '').toLowerCase()) {
      actions.push({ label: `Search ${item.pivot}`, run: () => {
        identifier.value = item.pivot;
        identifier.dispatchEvent(new Event('input'));
        form.requestSubmit();
      } });
    }
    const link = { label: 'Open link ↗', url: item.url };
    if (graphView) {
      const edge = document.createElement('details');
      edge.className = 'evidence-edge';
      const label = document.createElement('summary');
      const source = profileKey(item.evidence);
      const target = profileKey(item.url);
      const direction = JSON.stringify([source, target]);
      const opposite = JSON.stringify([target, source]);
      if (shown.has(direction)) continue;
      const reverse = source !== target && outgoing.get(opposite);
      shown.add(direction);
      if (reverse) shown.add(opposite);
      label.textContent = reverse ? `${source} ↔ ${target} · Profiles link to each other`
        : `${source} → ${target} · Public link`;
      edge.append(label);
      if (reverse) actions.push({ label: 'View link back ↗', url: reverse.evidence });
      row(item.title, item.detail, link, true, actions, edge);
      results.append(edge);
    } else {
      row(item.title, `${item.source} · ${item.detail}`, link, true, actions);
    }
  }
}


const statLabels = {
  followers: 'Followers', following: 'Following', posts: 'Posts', likes: 'Likes',
  subscribers: 'Subscribers', videos: 'Videos', views: 'Views', repositories: 'Repositories', gists: 'Gists',
};

function safeWebUrl(value, image = false) {
  if (typeof value !== 'string') return null;
  const url = URL.parse(value);
  if (!url || url.username || url.password ||
      !(image ? url.protocol === 'https:' : ['https:', 'http:'].includes(url.protocol))) return null;
  return url.href;
}

function showCardImage(image, value) {
  const url = safeWebUrl(value, true);
  if (!url || image.getAttribute('src') === url) return;
  image.hidden = true;
  image.onload = () => { image.hidden = false; };
  image.onerror = () => { image.hidden = true; };
  image.src = url;
}

function accountAge(value) {
  const joined = new Date(value);
  if (!value || !Number.isFinite(joined.getTime())) return '';
  const months = (Date.now() - joined.getTime()) / 2_629_746_000;
  if (months < 0) return '';
  if (months < 1) return 'Joined this month';
  if (months < 12) return 'Joined about ' + Math.floor(months) + (months < 2 ? ' month ago' : ' months ago');
  return 'Joined about ' + Math.floor(months / 12) + (months < 24 ? ' year ago' : ' years ago');
}

async function enrichProfile(result, checkId, username, signal) {
  if (checkId !== 'youtube' && checkId !== 'tiktok') return null;
  try {
    const { profile } = await lookup({ mode: 'username-profile', checkId, value: username },
      AbortSignal.any([signal, AbortSignal.timeout(checkId === 'tiktok' ? 13000 : 8000)]));
    if (!profile || signal.aborted ||
        (profile.userId && result.profile?.userId && profile.userId !== result.profile.userId)) return null;
    return { ...result.profile, ...profile, stats: { ...result.profile?.stats, ...profile.stats } };
  } catch {
    return null;
  }
}

const scanGroups = [
  { id: 'social', label: 'Social and messaging', categories: ['social'] },
  { id: 'media', label: 'Creator and media', categories: ['art', 'blog', 'images', 'music', 'news', 'video'] },
  { id: 'tech', label: 'Developer and tech', categories: ['coding', 'tech'] },
  { id: 'gaming', label: 'Gaming', categories: ['gaming'] },
  { id: 'commerce', label: 'Commerce and links', categories: ['business', 'shopping'] },
  { id: 'other', label: 'Long tail', categories: [] },
];
const groupByCategory = new Map(scanGroups.flatMap(group => group.categories.map(category => [category, group.id])));
const scanStatusLabels = { found: 'Found', missing: 'No match', candidate: 'Possible match', unavailable: 'Inconclusive' };

function renderScanGroups({ checkIds, checkNames, checkCategories }) {
  const markers = new Map();
  const groups = new Map(scanGroups.map(({ id }) => [id, []]));
  for (const checkId of checkIds) {
    const dot = document.createElement('span');
    dot.className = 'scan-dot';
    dot.title = (checkNames?.[checkId] ?? checkId) + ' · Waiting';
    const groupId = groupByCategory.get(checkCategories?.[checkId]) ?? 'other';
    groups.get(groupId).push(dot);
    markers.set(checkId, { dot, groupId });
  }
  const sections = [];
  for (const { id, label } of scanGroups) {
    const dots = groups.get(id);
    if (!dots.length) continue;
    const section = document.createElement('section');
    const heading = document.createElement('h4');
    heading.className = 'scan-group-title';
    heading.textContent = label;
    const total = document.createElement('span');
    total.textContent = dots.length;
    heading.append(total);
    const grid = document.createElement('div');
    grid.className = 'scan-dots';
    grid.setAttribute('aria-hidden', 'true');
    grid.append(...dots);
    section.append(heading, grid);
    sections.push(section);
  }
  byId('scan-groups').replaceChildren(...sections);
  return markers;
}

function createProfileCard(item, checkId, username, groupId) {
  const node = byId('profile-card-template').content.firstElementChild.cloneNode(true);
  const find = selector => node.querySelector(selector);
  node.dataset.platform = item.source;
  node.dataset.group = groupId;
  node.dataset.checkId = checkId;
  find('.card-platform').textContent = item.source;
  const category = scanGroups.find(group => group.id === groupId && group.id !== 'other');
  if (category) {
    const label = find('.card-category');
    label.textContent = category.label;
    label.hidden = false;
  }
  find('.card-evidence').textContent = lookupDetail(item, 'Public profile check.');
  find('summary').setAttribute('aria-label', 'Details for ' + item.source);
  const profileLink = find('.card-open');
  const url = safeWebUrl(item.url);
  if (url) {
    profileLink.href = url;
    profileLink.setAttribute('aria-label', 'Open profile on ' + item.source);
    profileLink.hidden = false;
  }
  const evidenceLink = find('.card-source');
  const evidenceUrl = safeWebUrl(item.evidence ?? item.url);
  if (evidenceUrl) {
    evidenceLink.href = evidenceUrl;
    evidenceLink.hidden = false;
  }
  const update = profile => {
    const cleanHandle = String(profile.handle || username).replace(/^@+/, '');
    const name = find('.card-name');
    name.textContent = profile.name || '@' + cleanHandle;
    name.title = name.textContent;
    const handle = find('.card-handle');
    handle.textContent = '@' + cleanHandle;
    handle.title = handle.textContent;
    handle.hidden = !profile.name;
    const age = find('.card-age');
    const ageLabel = accountAge(profile.joined ?? profile.joinedMonth);
    age.querySelector('dd').textContent = ageLabel;
    age.hidden = !ageLabel;
    showCardImage(find('.card-banner-img'), profile.banner);
    find('.card-avatar-initials').textContent = Array.from(profile.name || profile.handle || username)[0].toUpperCase();
    showCardImage(find('.card-avatar'), profile.avatar);
    const stats = find('.card-stats');
    const accountDetails = find('.card-account-details');
    stats.replaceChildren();
    accountDetails.replaceChildren();
    for (const [key, label] of Object.entries(statLabels)) {
      const value = profile.stats?.[key];
      if (value === undefined) continue;
      const term = document.createElement('dt');
      const number = document.createElement('dd');
      term.textContent = label;
      number.textContent = typeof value === 'number' ? value.toLocaleString() : value;
      if (stats.childElementCount < 2) {
        const pair = document.createElement('div');
        number.title = number.textContent;
        pair.append(term, number);
        stats.append(pair);
      } else {
        accountDetails.append(term, number);
      }
    }
    stats.hidden = !stats.childElementCount;
    find('.card-no-stats').hidden = !stats.hidden;
    for (const [label, value] of [[profile.joined ? 'Joined' : 'Join month', profile.joined ?? profile.joinedMonth], ['User ID', profile.userId]]) {
      if (!value) continue;
      const term = document.createElement('dt');
      const field = document.createElement('dd');
      term.textContent = label;
      field.textContent = value;
      accountDetails.append(term, field);
    }
    const enrichment = find('.card-enrichment-source');
    const enrichmentUrl = safeWebUrl(profile.enrichmentSource);
    if (enrichmentUrl) {
      enrichment.href = enrichmentUrl;
      enrichment.hidden = false;
    }
  };
  update(item.profile ?? {});
  return { node, update };
}

async function showLiveUsername(value, id, signal, entrance) {
  if (!/^[a-z\d][a-z\d_.-]{0,62}$/i.test(value)) throw new Error('Enter a username with up to 63 letters, numbers, dots, underscores, or hyphens.');
  const manifest = (await loadSettings()).usernameStream;
  if (id !== activeLookup || signal.aborted) return;
  if (!manifest?.checkIds?.length || !Number.isSafeInteger(manifest.batchSize) || manifest.batchSize < 1) {
    throw new Error('The site list could not be loaded. Try again.');
  }
  const { checkIds } = manifest;
  const count = byId('checked-count');
  const state = byId('scan-state');
  const cards = byId('profile-cards');
  const possible = byId('possible-cards');
  const possibleDisclosure = byId('possible-profiles');
  const placeholder = byId('profile-empty');
  const matchCount = byId('profile-count');
  const sort = byId('profile-sort');
  const sortLabel = byId('profile-sort-label');
  sort.value = 'arrival';
  sortLabel.hidden = true;
  placeholder.hidden = false;
  placeholder.textContent = 'Waiting for confirmed profiles…';
  matchCount.textContent = 'Confirmed profiles';
  possibleDisclosure.hidden = true;
  possibleDisclosure.open = false;
  possible.replaceChildren();
  cards.replaceChildren();
  const markers = renderScanGroups(manifest);
  let found = 0;
  let candidates = 0;
  let unavailable = 0;
  const outcomes = new Map();
  const arrival = [];
  const updateCount = () => { count.textContent = outcomes.size + ' / ' + checkIds.length + ' checked'; };
  updateCount();
  state.textContent = 'Searching…';
  byId('username-results').hidden = false;

  await scanUsername(value, manifest, {
    signal,
    onOutcome({ checkId, result: outcome }) {
      if (id !== activeLookup || outcomes.has(checkId)) return;
      const result = { ...outcome, checkId };
      outcomes.set(checkId, result);
      const { dot, groupId } = markers.get(checkId);
      dot.dataset.status = result.status;
      dot.title = result.source + ' · ' + scanStatusLabels[result.status];
      updateCount();
      if (result.status === 'found') {
        placeholder.hidden = true;
        const card = createProfileCard(result, checkId, value, groupId);
        cards.append(card.node);
        arrival.push(card.node);
        enrichProfile(result, checkId, value, signal).then(profile => {
          if (!profile || id !== activeLookup || signal.aborted) return;
          result.profile = profile;
          card.update(profile);
        });
        matchCount.textContent = 'Confirmed profiles (' + ++found + ')';
        if (found === 1) {
          entrance.then(() => {
            if (id === activeLookup && !signal.aborted && report.dataset.state === 'waiting') {
              setUsernameReportState('scanning');
            }
          });
        }
      } else if (result.status === 'candidate') {
        possibleDisclosure.hidden = false;
        byId('possible-count').textContent = 'Possible matches (' + ++candidates + ')';
        possible.append(createProfileCard(result, checkId, value, groupId).node);
      } else if (result.status === 'unavailable') unavailable++;
    },
  });
  if (id !== activeLookup || signal.aborted) return;
  const inconclusive = candidates + unavailable;
  state.textContent = 'Scan complete · ' + inconclusive + ' inconclusive';
  if (!found) placeholder.textContent = 'No confirmed profiles found for @' + value + '.';
  if (found > 1) sortLabel.hidden = false;
  sort.onchange = () => {
    const ordered = sort.value === 'arrival' ? arrival : [...arrival].sort(
      (a, b) => a.dataset.platform.localeCompare(b.dataset.platform),
    );
    cards.append(...ordered);
  };
  return {
    results: checkIds.map(checkId => outcomes.get(checkId)),
    coverage: { planned: checkIds.length, checked: outcomes.size, found, candidates, unavailable, inconclusive },
  };
}

function setUsernameReportState(state) {
  const focused = document.activeElement;
  report.dataset.state = state;
  form.inert = false;
  if (focused === byId('cancel-username-wait')) {
    const target = state === 'scanning' ? 'cancel-username-results' : 'report-title';
    byId(target).focus({ preventScroll: true });
  } else if (focused === byId('cancel-username-results') && state !== 'scanning') {
    byId('report-title').focus({ preventScroll: true });
  }
}

function lookupDetail(item, fallback) {
  const detail = item.detail ?? fallback;
  const checked = item.checkedAt && new Date(item.checkedAt).toLocaleTimeString([], { hour: 'numeric', minute: '2-digit' });
  return checked ? `${detail} · Checked at ${checked}` : detail;
}

async function lookup(input, signal) {
  const response = await fetch('/api/lookup', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(input),
    signal,
  });
  const data = await response.json();
  if (!response.ok) throw new Error(data.error || 'Lookup failed.');
  return data;
}

function showDiscord(data) {
  const [item] = data.results;
  summary.textContent = 'Discord profile link for this User ID.';
  row(item.source, item.detail, { label: 'Open in Discord ↗', url: item.url });
}

function showInvestigation(model) {
  const section = document.createElement('section');
  section.className = 'investigation';
  section.setAttribute('aria-labelledby', 'investigation-heading');
  const heading = document.createElement('h3');
  heading.id = 'investigation-heading';
  heading.textContent = 'Email investigation';
  const coverage = document.createElement('p');
  coverage.className = 'investigation-coverage';
  coverage.textContent = [
    model.breachCoverage, model.incomplete && 'Some source checks were incomplete.',
    !model.branches.length && 'No evidence to map from the sources that responded.',
  ].filter(Boolean).join(' ');
  section.append(heading, coverage);
  results.append(section);
  if (!model.branches.length) return;

  const hub = document.createElement('p');
  hub.className = 'investigation-hub';
  hub.dir = 'auto';
  hub.textContent = model.email;
  const branches = document.createElement('div');
  branches.className = 'investigation-branches';
  branches.setAttribute('role', 'group');
  branches.setAttribute('aria-label', 'Evidence categories');
  const findings = document.createElement('div');
  findings.id = 'investigation-findings';
  findings.className = 'investigation-findings';
  findings.setAttribute('aria-live', 'polite');
  section.append(hub, branches, findings);

  function selectBranch(selected) {
    for (const button of branches.children) {
      button.setAttribute('aria-pressed', String(button === branches.children[selected]));
    }
    findings.replaceChildren();
    for (const item of model.branches[selected].items) {
      const sources = item.sources ?? [];
      const primary = item.url && { label: sources.length ? 'Open result ↗' : 'Breach details ↗', url: item.url };
      const actions = sources.map(source => ({ label: `${source.name} evidence ↗`, url: source.evidence }));
      if (item.pivot) {
        actions.push({ label: `Search @${item.pivot}`, run: () => {
          identifier.value = '@' + item.pivot;
          identifier.dispatchEvent(new Event('input'));
          form.requestSubmit();
        } });
      }
      row(item.title, item.detail || sources.map(source => source.detail).join(' · '), primary, false, actions, findings);
    }
  }
  model.branches.forEach((branch, index) => {
    const button = document.createElement('button');
    button.type = 'button';
    button.setAttribute('aria-controls', findings.id);
    button.textContent = `${branch.title} · ${branch.items.length}`;
    button.addEventListener('click', () => selectBranch(index));
    branches.append(button);
  });
  selectBranch(0);
}

function showEmail(data, email) {
  const investigation = emailInvestigation(email, data);
  showInvestigation(investigation);
  const github = data.githubEmail;
  const commits = data.githubCommits;
  const gravatar = data.connections;
  const publicEmail = data.publicEmail ?? [];
  const registrations = data.registrations ?? [];
  const reports = [github, commits, gravatar, ...publicEmail].filter(Boolean);
  const hasEvidence = reports.some(source => source.links.length) || registrations.some(source => source.status === 'registered');
  const { incomplete } = investigation;
  summary.textContent = hasEvidence
    ? incomplete ? 'Found matches for this email. Some source checks were incomplete.' : 'Found matches for this email.'
    : incomplete ? 'No matches verified. Some source checks were incomplete.' : 'No matches in the sources checked.';
  for (const source of registrations) {
    const notes = {
      registered: 'Email already in use. The service did not return a username or profile link.',
      available: 'The service reported that this email is available for signup.',
      limited: 'The service rate-limited this check.',
      unavailable: 'The service did not give a clear answer.',
    };
    row(source.source, notes[source.status], null, source.status === 'registered');
  }
  if (!hasEvidence) {
    row('Looking for your own signups?', 'Private registrations usually stay with the service. Check your inbox for welcome and verification messages.',
      { label: 'Find my accounts', run: () => { window.location.href = '/inbox'; } });
  }
  for (const source of publicEmail) {
    if (source.links.length) {
      showConnections(source, source.source);
    } else {
      const notes = {
        missing: 'No public record found for this exact email.',
        limited: 'This source rate-limited the lookup.',
        unavailable: 'This source could not be checked.',
      };
      row(source.source, notes[source.status]);
    }
  }
  if (github && github.status !== 'skipped') {
    if (github.links.length) showConnections(github, 'GitHub profiles that list this email');
    else {
      const notes = {
        checked: 'No public GitHub profile listed this exact email.',
        partial: 'No exact match was verified. GitHub search returned incomplete results or withheld some profile email fields.',
        unavailable: 'GitHub could not be checked. Try again later.',
      };
      row('GitHub public accounts', github.detail ?? notes[github.status]);
    }
  }
  if (commits && commits.status !== 'skipped') {
    if (commits.links.length) showConnections(commits, 'GitHub accounts linked to commits using this email');
    else if (commits.status === 'unavailable') row('GitHub public commits', commits.detail ?? 'GitHub commit search could not be checked. Try again later.');
    else row('GitHub public commits', commits.status === 'partial' ? 'No linked account in the commits checked. The search was incomplete.' : 'No account was linked to an exact author-email match in the commits checked.');
    if (commits.unlinked) row('Unlinked commits', `${commits.unlinked} matching commit(s) did not yield a verifiable account link.`);
    if (commits.links.length && commits.status === 'partial') row('Commit search coverage', 'The results cover the first 25 commits returned by GitHub or fewer if its search was incomplete.');
  }
  showConnections(gravatar, 'Gravatar profile and its published links');
  const dns = {
    found: 'Mail servers listed',
    null: 'Domain publishes a null MX record',
    missing: 'No explicit MX record returned',
    'unknown-domain': 'Domain could not be found',
    unavailable: 'DNS lookup unavailable',
  };
  const hosts = data.dns.hosts.length ? ` · ${data.dns.hosts.join(', ')}` : '';
  row('Domain mail routing', `${data.dns.domain} · ${dns[data.dns.status]}${hosts}. MX records cannot verify a mailbox.`);
  if (data.status !== 'checked') {
    const exposureNote = {
      manual: 'Check for free on Have I Been Pwned. Enter the address there to see any known breaches.',
      credentials: 'The breach provider rejected the configured key or plan.',
      limited: 'The breach provider rate limit was reached.',
      unavailable: 'The breach provider did not return a usable result.',
    };
    row('Breach exposure', exposureNote[data.status], { label: 'Check email for free ↗', url: 'https://haveibeenpwned.com/' });
  } else if (!data.results.length) {
    row('Breach exposure', 'Have I Been Pwned returned no known breach records.');
  }
  for (const item of data.results) {
    row(item.title, [item.date, ...item.categories].filter(Boolean).join(' · '),
      item.url && { label: 'Breach details ↗', url: item.url });
  }
  return hasEvidence || data.results.length ? 'ready' : 'empty';
}

function showEmailHandleLead(email) {
  const handle = email.split('@')[0].split('+')[0];
  if (!/^[a-z][a-z\d_.-]{1,62}$/i.test(handle)) return;
  const section = document.createElement('div');
  section.className = 'row';
  const text = document.createElement('p');
  text.textContent = `Optional next step. The part before @ (${handle}) may be a username.`;
  const button = document.createElement('button');
  button.type = 'button';
  button.className = 'secondary';
  button.textContent = 'Start a separate username search';
  button.addEventListener('click', () => {
    identifier.value = handle;
    identifier.dispatchEvent(new Event('input'));
    form.requestSubmit();
  });
  section.append(text, button);
  results.append(section);
}

identifier.addEventListener('input', () => {
  consent.checked = false;
  updateInput();
});

form.addEventListener('submit', async event => {
  event.preventDefault();
  updateInput();
  const searchMode = mode();
  const input = identifier.value.trim();
  const social = socialProfileInput(input);
  const value = social?.handle ?? (searchMode === 'github-profile' ? githubProfileHandle(input) : searchMode === 'username' ? input.replace(/^@/, '') : input);
  const id = ++activeLookup;
  lookupController?.abort();
  lookupController = new AbortController();
  const signal = lookupController.signal;
  const liveSearch = searchMode === 'username';
  byId('scan-identifier').textContent = value || 'Lookup';
  if (!liveSearch && !scanScreen.open) scanScreen.showModal();
  const reportLabel = { email: 'Email lookup', username: 'Username lookup', discord: 'Discord User ID', 'github-profile': 'GitHub profile' };
  report.classList.toggle('username-from-home', liveSearch && report.hidden);
  if (liveSearch) byId('username-search-title').textContent = 'Searching for @' + value + '…';
  openReport(social?.label ?? reportLabel[searchMode], value || 'Lookup', 'Checking sources…', liveSearch ? 'waiting' : 'loading');
  if (liveSearch) {
    byId('lookup').scrollIntoView({ block: 'nearest' });
    byId('cancel-username-wait').focus({ preventScroll: true });
  }
  submit.disabled = !liveSearch;
  try {
    if (liveSearch) {
      const entrance = Promise.allSettled(byId('username-search-status').getAnimations().map(animation => animation.finished));
      const data = await showLiveUsername(value, id, signal, entrance);
      await entrance;
      signal.throwIfAborted();
      if (!data || id !== activeLookup) return;
      currentReport = { type: 'username', username: value, ...data };
      exportButton.hidden = false;
      printButton.hidden = false;
      setUsernameReportState('ready');
      return;
    }
    const data = await lookup({
      mode: searchMode,
      value,
      platform: social?.platform,
      breachConsent: searchMode === 'email' && consent.checked,
      publicEmailConsent: searchMode === 'email',
      registrationConsent: searchMode === 'email',
      profileConsent: searchMode === 'email',
      githubConsent: searchMode === 'email',
    }, signal);
    if (id !== activeLookup) return;
    let reportState = 'ready';
    if (searchMode === 'email') {
      reportState = showEmail(data, value);
      showEmailHandleLead(value);
    }
    else if (searchMode === 'discord') showDiscord(data);
    else if (searchMode === 'social-profile') {
      const [item] = data.results;
      summary.textContent = {
        found: 'Public profile matched. A matching handle does not establish account ownership.',
        missing: 'The platform did not return a public profile for this handle.',
        unavailable: 'Ghostcheck could not verify this profile. Open it on the platform to check.',
      }[item.status];
      if (item.status === 'missing') reportState = 'empty';
      if (item.status === 'unavailable') reportState = 'error';
      row(item.source, lookupDetail(item, '@' + value), { label: 'Open profile ↗', url: item.url }, item.status === 'found', [{
        label: 'Search this username across sites',
        run: () => {
          identifier.value = value;
          identifier.dispatchEvent(new Event('input'));
          form.requestSubmit();
        },
      }]);
    }
    else if (searchMode === 'github-profile') {
      summary.textContent = 'Compare public profile details and follow published links. Review the source before linking accounts to the same person.';
      showConnections(data.connections, 'GitHub profile evidence', true);
      if (data.connections?.status === 'profile-missing') reportState = 'empty';
      if (data.connections?.status === 'unavailable') reportState = 'error';
    }
    currentReport = { type: searchMode, ...data };
    exportButton.hidden = false;
    printButton.hidden = false;
    report.dataset.state = reportState;
  } catch (error) {
    if (id === activeLookup) {
      summary.textContent = signal.aborted ? 'Search canceled.' : error.message || 'Lookup failed. Try again.';
      const state = signal.aborted ? 'ready' : 'error';
      if (liveSearch) {
        if (!byId('username-results').hidden) {
          byId('scan-state').textContent = summary.textContent;
          byId('profile-empty').textContent = signal.aborted ? 'No confirmed profiles before cancellation.' : 'Try the search again.';
        }
        setUsernameReportState(state);
      } else {
        report.dataset.state = state;
      }
    }
  } finally {
    if (id === activeLookup) {
      submit.disabled = false;
      submit.setAttribute('aria-label', searchMode === 'email' ? 'Scan email' : 'Scan');
      scanScreen.close();
      if (!liveSearch) {
        byId('report-title').focus({ preventScroll: true });
        report.scrollIntoView({ block: 'start' });
      }
    }
  }
});

function resetSearch(placeholder = 'Enter a username') {
  ++activeLookup;
  lookupController?.abort();
  report.hidden = true;
  form.inert = false;
  currentReport = null;
  submit.disabled = false;
  identifier.value = '';
  identifier.placeholder = placeholder;
  consent.checked = false;
  updateInput();
  if (placeholder === 'Enter an email address') {
    byId('kind').textContent = 'Email';
    byId('kind').hidden = false;
    byId('username-tool').classList.remove('active-tool');
    byId('email-tool').classList.add('active-tool');
  }
  identifier.focus();
}

newSearch.addEventListener('click', () => resetSearch());
byId('username-tool').addEventListener('click', event => { event.preventDefault(); resetSearch(); });
byId('email-tool').addEventListener('click', event => { event.preventDefault(); resetSearch('Enter an email address'); });

byId('cancel-search').addEventListener('click', () => lookupController?.abort());
byId('cancel-username-wait').addEventListener('click', () => lookupController?.abort());
byId('cancel-username-results').addEventListener('click', () => lookupController?.abort());
scanScreen.addEventListener('cancel', event => {
  event.preventDefault();
  lookupController?.abort();
});

byId('demo').addEventListener('click', () => {
  activeLookup++;
  lookupController?.abort();
  submit.disabled = false;
  submit.setAttribute('aria-label', mode() === 'email' ? 'Scan email' : 'Scan');
  const email = 'alex@example.com';
  const sample = {
    status: 'checked',
    dns: { domain: 'example.com', status: 'found', hosts: ['mail.example.com'] },
    registrations: [{ source: 'Example Platform', status: 'registered' }],
    results: [
      { title: 'Example Forum', date: '2022-07-14', categories: ['Email addresses', 'Usernames'] },
      { title: 'Example Shop', date: '2024-11-06', categories: ['Email addresses'] },
    ],
  };
  openReport('Sample · Fictional data', email, 'Example of an email investigation.');
  showEmail(sample, email);
});

exportButton.addEventListener('click', () => {
  if (!currentReport) return;
  const url = URL.createObjectURL(new Blob([JSON.stringify(currentReport, null, 2)], { type: 'application/json' }));
  const link = document.createElement('a');
  link.href = url;
  link.download = 'ghostcheck-report.json';
  link.click();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
});

printButton.addEventListener('click', () => window.print());

const breachForm = byId('breach-form');
breachForm.addEventListener('submit', async event => {
  event.preventDefault();
  const domain = byId('breach-domain').value.trim().toLowerCase();
  const button = breachForm.querySelector('button');
  const status = byId('breach-status');
  const incidents = byId('breach-results');
  button.disabled = true;
  incidents.replaceChildren();
  status.textContent = 'Looking for public breach reports for ' + domain + '…';
  try {
    const history = await lookup({ mode: 'breach-domain', value: domain });
    status.textContent = history.status === 'limited' ? 'The source rate-limited this check. Try again later.'
      : history.status !== 'checked' ? 'The public breach catalog is unavailable. Try again later.'
      : history.results.length ? domain + ' · ' + history.results.length + ' public breach report(s)'
      : 'No public breach reports found for ' + domain + ' in Have I Been Pwned.';
    for (const item of history.results) {
      row(item.title, [item.date, ...item.categories].filter(Boolean).join(' · '),
        { label: 'Breach details ↗', url: item.url }, false, [], incidents);
    }
  } catch (error) {
    status.textContent = error.message || 'Could not check this website.';
  } finally {
    button.disabled = false;
  }
});

let settings;
function loadSettings() {
  settings ??= fetch('/api/settings')
    .then(response => {
      if (!response.ok) throw new Error('Settings unavailable');
      return response.json();
    })
    .then(data => { emailApi = data.emailApi === true; updateInput(); return data; })
    .catch(() => { settings = undefined; return {}; });
  return settings;
}
loadSettings();
