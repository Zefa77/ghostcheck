const services = new Map([
  ['github.com', 'GitHub'], ['discord.com', 'Discord'], ['discordapp.com', 'Discord'],
  ['roblox.com', 'Roblox'], ['steampowered.com', 'Steam'], ['epicgames.com', 'Epic Games'],
  ['instagram.com', 'Instagram'], ['facebookmail.com', 'Facebook'], ['tiktok.com', 'TikTok'],
  ['twitch.tv', 'Twitch'], ['reddit.com', 'Reddit'], ['spotify.com', 'Spotify'],
  ['chess.com', 'Chess.com'], ['gitlab.com', 'GitLab'], ['microsoft.com', 'Microsoft'],
  ['apple.com', 'Apple'], ['snapchat.com', 'Snapchat'], ['linkedin.com', 'LinkedIn'],
  ['twitter.com', 'X'], ['x.com', 'X'], ['pinterest.com', 'Pinterest'],
]);

function decodeSubject(value) {
  return value.replace(/\?=\s+=\?/g, '?==?').replace(/=\?([^?]+)\?([BQ])\?([^?]*)\?=/gi, (word, charset, format, data) => {
    try {
      const raw = format.toUpperCase() === 'B' ? atob(data) : data.replaceAll('_', ' ')
        .replace(/=([a-f\d]{2})/gi, (_, hex) => String.fromCharCode(parseInt(hex, 16)));
      return new TextDecoder(charset).decode(Uint8Array.from(raw, char => char.charCodeAt(0)));
    } catch {
      return word;
    }
  });
}

function accountEvidence(headers) {
  const sender = (headers.get('from') ?? '').match(/<([^<>]+)>\s*$/)?.[1] ?? headers.get('from')?.trim();
  const domain = sender?.match(/^[^\s@]+@([a-z\d.-]+)$/i)?.[1].toLowerCase();
  if (!domain) return;
  const service = [...services].find(([host]) => domain === host || domain.endsWith('.' + host))?.[1];
  if (!service) return;
  const subject = decodeSubject(headers.get('subject') ?? '');
  const signup = /\b(verify|confirm|verification|confirmation)\b.{0,45}\b(e-?mail|address|account|registration)\b|\b(e-?mail|account)\b.{0,35}\bverification\b|\bthanks for (signing up|registering)\b|\bwelcome to\b|\baccount (created|activated)\b/i.test(subject);
  const activity = /\b(password reset|reset your password|password changed|new (sign.in|log.in|login)|security alert|sign.in code|login code)\b/i.test(subject);
  if (!signup && !activity) return;
  return {
    service, signup, sender, recipient: (headers.get('delivered-to') ?? headers.get('to') ?? '').slice(0, 250),
    subject: subject.replace(/\b\d{4,}\b/g, '••••').slice(0, 250),
    date: (headers.get('date') ?? '').slice(0, 100),
  };
}

export async function scanMailbox(file, { signal, onProgress = () => {} } = {}) {
  const reader = file.stream().getReader();
  const decoder = new TextDecoder();
  const groups = new Map();
  let bytes = 0;
  let messages = 0;
  let line = '';
  let headers = null;
  let field;
  let longLine = false;

  function readLine(value) {
    value = value.replace(/\r$/, '');
    if (/^From \S+ .+\d{4}(?:\s.*)?$/.test(value)) {
      headers = new Map();
      field = undefined;
      messages++;
      return;
    }
    if (!headers) return;
    if (!value) {
      const evidence = accountEvidence(headers);
      headers = null;
      if (!evidence) return;
      const group = groups.get(evidence.service) ?? { service: evidence.service, signupCount: 0, activityCount: 0, evidence: [] };
      if (evidence.signup) group.signupCount++;
      else group.activityCount++;
      group.evidence.push(evidence);
      group.evidence.sort((a, b) => Number(b.signup) - Number(a.signup) || (Date.parse(b.date) || 0) - (Date.parse(a.date) || 0));
      group.evidence.length = Math.min(group.evidence.length, 5);
      groups.set(evidence.service, group);
      return;
    }
    if (/^[ \t]/.test(value)) {
      if (field) headers.set(field, (headers.get(field) + ' ' + value.trim()).slice(0, 4096));
      return;
    }
    const match = value.match(/^([\w-]+):\s*(.*)$/);
    const name = match?.[1].toLowerCase();
    field = ['from', 'to', 'delivered-to', 'subject', 'date'].includes(name) && !headers.has(name) ? name : undefined;
    if (field) headers.set(field, match[2].slice(0, 4096));
  }

  try {
    while (true) {
      signal?.throwIfAborted();
      const { done, value } = await reader.read();
      if (done) break;
      bytes += value.byteLength;
      const chunk = decoder.decode(value, { stream: true });
      let start = 0;
      for (let end = chunk.indexOf('\n'); end !== -1; end = chunk.indexOf('\n', start)) {
        if (!longLine && line.length + end - start <= 8192) readLine(line + chunk.slice(start, end));
        line = '';
        longLine = false;
        start = end + 1;
      }
      if (!longLine && line.length + chunk.length - start <= 8192) line += chunk.slice(start);
      else longLine = true;
      onProgress(bytes, messages);
      await new Promise(resolve => setTimeout(resolve, 0));
    }
    if (!longLine && line) readLine(line + decoder.decode());
    return { messages, groups: [...groups.values()].sort((a, b) => b.signupCount - a.signupCount || b.activityCount - a.activityCount) };
  } finally {
    await reader.cancel().catch(() => {});
    reader.releaseLock();
  }
}
