const profileImageHosts = [
  'avatars.githubusercontent.com', 'github.com', '*.cdninstagram.com', '*.fbcdn.net',
  '*.tiktokcdn.com', '*.tiktokcdn-us.com', '*.byteoversea.com', 'pbs.twimg.com',
  'yt3.googleusercontent.com', 'yt3.ggpht.com', 'cdn.bsky.app', 'gitlab.com', 'secure.gravatar.com',
];
export const profileImagePolicy = "img-src 'self' " + profileImageHosts.map(host => 'https://' + host).join(' ');

function profileImage(value) {
  const url = typeof value === 'string' ? URL.parse(value.startsWith('//') ? 'https:' + value : value) : null;
  if (!url || url.protocol !== 'https:' || url.username || url.password || url.port) return undefined;
  return profileImageHosts.some(host => host.startsWith('*.') ? url.hostname.endsWith(host.slice(1))
    : url.hostname === host) ? url.href : undefined;
}

function profileText(value) {
  return typeof value === 'string' ? value.trim().slice(0, 160) || undefined : undefined;
}

function publicCount(value) {
  if (Number.isSafeInteger(value) && value >= 0) return value;
  if (typeof value !== 'string') return undefined;
  if (/^\d+(?:\.\d+)?[KMBT]$/i.test(value)) return value.toUpperCase();
  if (/^(?:\d+|\d{1,3}(?:,\d{3})+)$/.test(value)) {
    const count = Number(value.replaceAll(',', ''));
    if (Number.isSafeInteger(count)) return count;
  }
}

export function normalizeProfile(profile) {
  const { stats = {}, handle, name, userId, joined, joinedMonth, avatar, banner, enrichmentSource } = profile;
  const counts = Object.fromEntries(Object.entries(stats).map(([key, value]) => [key, publicCount(value)])
    .filter(([, value]) => value !== undefined));
  const id = Number.isSafeInteger(userId) && userId >= 0 ? String(userId)
    : typeof userId === 'string' && /^[\w:-]{1,160}$/.test(userId) ? userId : undefined;
  return Object.fromEntries(Object.entries({
    handle: profileText(handle), name: profileText(name), userId: id,
    joined: typeof joined === 'string' && /^\d{4}-\d{2}-\d{2}(?:T|$)/.test(joined) ? joined.slice(0, 10) : undefined,
    joinedMonth: typeof joinedMonth === 'string' && /^\d{4}-\d{2}$/.test(joinedMonth) ? joinedMonth : undefined,
    avatar: profileImage(avatar), banner: profileImage(banner), enrichmentSource,
    stats: Object.keys(counts).length ? counts : undefined,
  }).filter(([, value]) => value !== undefined));
}

export function decodeProfileEntities(value = '') {
  const named = { amp: '&', quot: '"', apos: "'", lt: '<', gt: '>', nbsp: ' ' };
  return value.replace(/&(#x[\da-f]+|#\d+|amp|quot|apos|lt|gt|nbsp);/gi, (entity, code) => {
    if (code[0] !== '#') return named[code.toLowerCase()];
    const point = code[1].toLowerCase() === 'x' ? Number.parseInt(code.slice(2), 16) : Number(code.slice(1));
    return point <= 0x10ffff ? String.fromCodePoint(point) : entity;
  });
}

function profileAttributes(tag) {
  return Object.fromEntries(Array.from(tag.matchAll(/\s([\w:-]+)\s*=\s*(["'])(.*?)\2/gs),
    ([, name, , value]) => [name.toLowerCase(), decodeProfileEntities(value)]));
}

export function profileMeta(page) {
  return Object.fromEntries(Array.from(page.matchAll(/<meta\s(?:[^"'<>]|"[^"]*"|'[^']*')*>/gi), ([tag]) => {
    const fields = profileAttributes(tag);
    return [fields.property ?? fields.name, fields.content];
  }));
}

function profileTitleParts(title) {
  const heading = title?.match(/^(.*)\s+\(@([a-z\d_.-]+)\)(?=\s*(?:[•·|/]|on X)|$)/i);
  return heading ? { name: heading[1].trim(), handle: heading[2] } : {};
}

function exactProfilePath(value, host, path) {
  if (typeof value !== 'string') return false;
  const url = URL.parse(value, 'https://' + host);
  return ['https:', 'http:'].includes(url?.protocol) && !url.username && !url.password &&
    url.hostname.replace(/^www\./, '') === host &&
    url.pathname.replace(/\/$/, '').toLowerCase() === path.toLowerCase();
}

function statText(text, label) {
  if (typeof text !== 'string') return undefined;
  return text.match(new RegExp('\\b(\\d[\\d,.]*[KMBT]?)\\s+' + label + '\\b', 'i'))?.[1];
}

export function instagramMetadata(page, meta, title, username) {
  const description = meta['og:description'];
  const stats = { followers: statText(description, 'followers'), following: statText(description, 'following'), posts: statText(description, 'posts') };
  const userId = exactProfilePath(meta['og:url'], 'instagram.com', '/' + username)
    ? page.match(/"page_id":"profilePage_(\d+)","profile_id":"\1","sub_path":"posts"/i)?.[1] : undefined;
  return normalizeProfile({ ...profileTitleParts(title), avatar: meta['og:image'], stats, userId });
}

function associatedXLink(page, username, path) {
  for (const match of page.matchAll(/<a\s([^>]+)>([\s\S]*?)<\/a>/gi)) {
    if (!exactProfilePath(profileAttributes(' ' + match[1]).href, 'x.com', '/' + username + '/' + path)) continue;
    return decodeProfileEntities(match[2].replace(/<[^>]*>/g, ' ')).replace(/\s+/g, ' ').trim();
  }
}

export function xProfileData(page, username) {
  const meta = profileMeta(page);
  const title = profileTitleParts(meta['og:title']);
  if (meta['og:type'] !== 'profile' || title.handle?.toLowerCase() !== username.toLowerCase() ||
      !exactProfilePath(meta['og:url'] ?? [...page.matchAll(/<link\s[^>]+>/gi)]
        .map(([tag]) => profileAttributes(tag)).find(link => link.rel === 'canonical')?.href, 'x.com', '/' + username)) return null;

  const banner = [...page.matchAll(/<link\s[^>]+>/gi)].map(([tag]) => profileAttributes(tag))
    .find(link => link.rel === 'preload' && link.as === 'image' &&
      /^https:\/\/pbs\.twimg\.com\/profile_banners\/\d+\//.test(link.href ?? ''))?.href;
  const joined = associatedXLink(page, username, 'about')?.match(/^Joined ([A-Za-z]+) (\d{4})$/);
  const date = joined ? Date.parse(joined[1] + ' 1, ' + joined[2] + ' UTC') : NaN;
  const followers = associatedXLink(page, username, 'verified_followers') ?? associatedXLink(page, username, 'followers');
  return normalizeProfile({
    ...title, avatar: meta['og:image'], banner, userId: banner?.match(/\/profile_banners\/(\d+)\//)?.[1],
    joinedMonth: Number.isFinite(date) ? new Date(date).toISOString().slice(0, 7) : undefined,
    stats: {
      followers: statText(followers, 'followers'),
      following: statText(associatedXLink(page, username, 'following'), 'following'),
      posts: page.match(/>\s*(\d[\d,.]*[KMBT]?)\s+posts\s*<\/(?:div|span)>/i)?.[1],
    },
  });
}

export function youtubeInitialData(page) {
  const assignment = /\bvar ytInitialData\s*=\s*/.exec(page);
  if (!assignment) return null;
  const start = assignment.index + assignment[0].length;
  const end = page.indexOf('</script>', start);
  if (end < 0) return null;
  try { return JSON.parse(page.slice(start, end).trim().replace(/;$/, '')); }
  catch { return null; }
}

export function youtubeProfileData(data, username) {
  const channel = data?.metadata?.channelMetadataRenderer;
  if (!Array.isArray(channel?.ownerUrls)) return null;
  const exact = channel.ownerUrls.find(url => exactProfilePath(url, 'youtube.com', '/@' + username));
  if (!exact || !/^UC[\w-]{22}$/.test(channel.externalId ?? '')) return null;
  const header = data.header?.pageHeaderRenderer?.content?.pageHeaderViewModel;
  const texts = header?.metadata?.contentMetadataViewModel?.metadataRows
    ?.flatMap(row => row.metadataParts?.map(part => part.text?.content) ?? []).filter(text => typeof text === 'string').join(' ');
  return normalizeProfile({
    handle: new URL(exact, 'https://www.youtube.com').pathname.slice(2).replace(/\/$/, ''),
    name: channel.title, userId: channel.externalId, avatar: channel.avatar?.thumbnails?.[0]?.url,
    banner: header?.banner?.imageBannerViewModel?.image?.sources?.[0]?.url ?? data.header?.c4TabbedHeaderRenderer?.banner?.thumbnails?.[0]?.url,
    stats: { subscribers: statText(texts, 'subscribers'), videos: statText(texts, 'videos') },
  });
}

export function youtubeAboutData(page, username) {
  const data = youtubeInitialData(page);
  const channel = youtubeProfileData(data, username);
  if (!channel) return null;
  const panels = data.onResponseReceivedEndpoints ?? [];
  for (const panel of panels) {
    const sections = panel.showEngagementPanelEndpoint?.engagementPanel?.engagementPanelSectionListRenderer
      ?.content?.sectionListRenderer?.contents ?? [];
    for (const section of sections) {
      for (const item of section.itemSectionRenderer?.contents ?? []) {
        const about = item.aboutChannelRenderer?.metadata?.aboutChannelViewModel;
        if (about?.channelId !== channel.userId ||
            !exactProfilePath(about.canonicalChannelUrl, 'youtube.com', '/@' + username)) continue;
        const printedDate = about.joinedDateText?.content?.match(/^Joined ([A-Za-z]{3,9} \d{1,2}, \d{4})$/)?.[1];
        const date = printedDate ? Date.parse(printedDate + ' UTC') : NaN;
        return normalizeProfile({
          userId: channel.userId,
          joined: Number.isFinite(date) ? new Date(date).toISOString() : undefined,
          stats: {
            subscribers: statText(about.subscriberCountText, 'subscribers'),
            videos: statText(about.videoCountText, 'videos'),
            views: statText(about.viewCountText, 'views'),
          },
        });
      }
    }
  }
  return null;
}

export function tiktokProfileData(page, username) {
  const script = /<script\b[^>]*\bid=["']__FRONTITY_CONNECT_STATE__["'][^>]*>([\s\S]*?)<\/script>/i.exec(page);
  if (!script) return null;
  let data;
  try { data = JSON.parse(script[1]).source?.data; }
  catch { return null; }
  const route = '/embed/@' + username.toLowerCase();
  const entry = Object.entries(data ?? {}).find(([key]) => key.replace(/\/$/, '').toLowerCase() === route)?.[1];
  const user = entry?.userInfo;
  if (user?.code !== 200 || typeof user.uniqueId !== 'string' || user.uniqueId.toLowerCase() !== username.toLowerCase()) return null;
  return normalizeProfile({
    handle: user.uniqueId, name: user.nickname, userId: user.id, avatar: user.avatarThumbUrl,
    stats: {
      followers: user.followerCount, following: user.followingCount, posts: user.videoCount, likes: user.heartCount,
    },
  });
}
