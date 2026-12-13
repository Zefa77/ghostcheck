const incompleteStatuses = new Set(['partial', 'unavailable', 'limited', 'credentials']);

function linkedFindings(reports) {
  const findings = new Map();
  for (const report of reports) {
    for (const link of report?.links ?? []) {
      const finding = findings.get(link.url) ?? { title: link.title, url: link.url, sources: [] };
      finding.pivot ??= link.pivot;
      if (!finding.sources.some(source => source.evidence === link.evidence && source.detail === link.detail)) {
        finding.sources.push({ name: link.source, evidence: link.evidence, detail: link.detail });
      }
      findings.set(link.url, finding);
    }
  }
  return [...findings.values()];
}

export function emailInvestigation(email, data) {
  const publicReports = [data.githubEmail, data.githubCommits, ...(data.publicEmail ?? [])];
  const registrations = data.registrations ?? [];
  const breaches = data.results ?? [];
  const branches = [
    { title: 'Direct email evidence', items: linkedFindings(publicReports) },
    { title: 'Gravatar links', items: linkedFindings([data.connections]) },
    {
      title: 'Registration signals',
      items: registrations.filter(item => item.status === 'registered').map(item => ({
        title: item.source,
        detail: 'The service reported that this email is already in use.',
      })),
    },
    {
      title: 'Known breaches',
      items: breaches.map(item => ({
        title: item.title,
        detail: [item.date, ...(item.categories ?? [])].filter(Boolean).join(' · '),
        url: item.url,
      })),
    },
  ].filter(branch => branch.items.length);

  const incomplete = [data, data.dns, data.connections, ...publicReports, ...registrations]
    .some(result => incompleteStatuses.has(result?.status));
  const breachCoverage = data.status === 'checked'
    ? breaches.length ? 'Known breach results included.' : 'No known breaches returned.'
    : incompleteStatuses.has(data.status) ? 'Breach lookup could not complete.' : 'Breach lookup not run.';

  return { email, branches, incomplete, breachCoverage };
}
