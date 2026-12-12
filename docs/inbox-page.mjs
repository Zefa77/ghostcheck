import { scanMailbox } from './inbox.mjs';

const fileInput = document.querySelector('#mailbox');
const status = document.querySelector('#inbox-status');
const results = document.querySelector('#inbox-results');
const stop = document.querySelector('#stop-inbox');
let active;

stop.addEventListener('click', () => active?.abort());
fileInput.addEventListener('change', async () => {
  const [file] = fileInput.files;
  if (!file) return;
  active?.abort();
  const controller = new AbortController();
  active = controller;
  results.replaceChildren();
  if (!/\.(mbox|mbx)$/i.test(file.name)) {
    status.textContent = 'Choose the .mbox file inside your export ZIP.';
    stop.hidden = true;
    fileInput.value = '';
    return;
  }
  stop.hidden = false;
  status.textContent = 'Reading inbox headers…';
  let lastUpdate = 0;
  try {
    const report = await scanMailbox(file, {
      signal: controller.signal,
      onProgress(bytes, messages) {
        if (active !== controller || performance.now() - lastUpdate < 250) return;
        lastUpdate = performance.now();
        status.textContent = `Scanning ${Math.floor(100 * bytes / file.size)}% · ${messages.toLocaleString()} messages`;
      },
    });
    if (active !== controller) return;
    status.textContent = report.messages
      ? `${report.groups.length} services with account-related messages · ${report.messages.toLocaleString()} messages scanned. Review the evidence for each service.`
      : 'No messages found. Check that you selected an extracted MBOX file.';
    for (const group of report.groups) {
      const details = document.createElement('details');
      const title = document.createElement('summary');
      title.className = 'result-group';
      title.textContent = `${group.service} · ${group.signupCount} signup or verification · ${group.activityCount} security or sign-in`;
      details.append(title);
      for (const evidence of group.evidence) {
        const row = document.createElement('div');
        row.className = 'row';
        const body = document.createElement('div');
        const subject = document.createElement('strong');
        subject.textContent = evidence.subject;
        const metadata = document.createElement('p');
        metadata.textContent = [evidence.sender, evidence.recipient, evidence.date].filter(Boolean).join(' · ');
        body.append(subject, metadata);
        row.append(body);
        details.append(row);
      }
      results.append(details);
    }
  } catch {
    if (active === controller) status.textContent = controller.signal.aborted ? 'Scan stopped.' : 'Could not read this inbox file.';
  } finally {
    if (active === controller) {
      stop.hidden = true;
      fileInput.value = '';
    }
  }
});
