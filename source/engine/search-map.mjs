const groups = [
  ['Social and communities', ['social']],
  ['Developer and technology', ['coding', 'tech']],
  ['Gaming and hobbies', ['gaming', 'hobby']],
  ['Art and media', ['art', 'images', 'music', 'video']],
  ['Publishing and business', ['blog', 'news', 'business', 'shopping']],
  ['Other platforms', ['misc']],
];

const labels = {
  queued: 'Queued',
  checking: 'Checking',
  missing: 'No match',
  found: 'Matching username',
  unavailable: 'Unavailable',
  candidate: 'Needs manual verification',
  manual: 'Manual check',
  skipped: 'Skipped',
};

const graphCenter = [50, 50];
const sourceMarksPerGroup = 11;
const goldenAngle = Math.PI * (3 - Math.sqrt(5));
const graphLayouts = [
  { anchor: [29, 30], profiles: [[14, 18], [34, 13], [12, 37], [24, 45]] },
  { anchor: [64, 24], profiles: [[56, 10], [77, 12], [82, 25], [53, 30]] },
  { anchor: [78, 52], profiles: [[90, 39], [92, 59], [77, 69], [63, 46]] },
  { anchor: [59, 75], profiles: [[55, 92], [72, 86], [44, 79], [66, 62]] },
  { anchor: [28, 74], profiles: [[15, 80], [31, 91], [13, 65], [37, 62]] },
  { anchor: [37, 47], profiles: [[40, 28], [24, 56], [36, 36], [44, 56]] },
];

export function showSearchMap(root, manifest, username) {
  const field = root.querySelector('.map-clusters');
  const findings = root.querySelector('.map-findings');
  const list = findings.querySelector('ul');
  const progress = root.querySelector('.map-progress');
  const detail = root.querySelector('.map-detail');
  const graph = root.querySelector('.match-graph');
  const lines = graph.querySelector('svg');
  const graphEmpty = root.querySelector('.match-graph-empty');
  const graphMore = root.querySelector('.match-graph-more');
  graph.querySelector('.match-graph-hub').title = '@' + username;
  let graphMatchCount = 0;
  const nodes = new Map();
  const matches = new Map();
  const sourceMarks = new Map();

  function drawEdge([x1, y1], [x2, y2], layer = lines) {
    const line = document.createElementNS(lines.namespaceURI, 'line');
    for (const [attribute, value] of Object.entries({ x1, y1, x2, y2, pathLength: 1 })) line.setAttribute(attribute, value);
    layer.append(line);
    return line;
  }

  function addSweep(edge, delay = 0) {
    const sweep = edge.cloneNode();
    sweep.classList.add('match-graph-sweep');
    sweep.style.setProperty('--sweep-delay', delay + 'ms');
    edge.after(sweep);
  }

  function addSourceMark(name, group) {
    const index = group.sourceMarkCount++;
    if (index >= sourceMarksPerGroup) return;
    const [x, y] = group.layout.anchor;
    const angle = (index + 1) * goldenAngle + x / 100;
    const radius = 5 + 12 * Math.sqrt(index / sourceMarksPerGroup);
    const point = [
      (x + Math.cos(angle) * radius).toFixed(2),
      (y + Math.sin(angle) * radius * 1.18).toFixed(2),
    ];
    const mark = document.createElementNS(lines.namespaceURI, 'g');
    mark.setAttribute('class', 'match-graph-source');
    mark.dataset.state = 'queued';
    addSweep(drawEdge(group.layout.anchor, point, mark), (index % 5) * 55);
    const dot = document.createElementNS(lines.namespaceURI, 'circle');
    dot.setAttribute('cx', point[0]);
    dot.setAttribute('cy', point[1]);
    dot.setAttribute('r', '.1');
    mark.append(dot);
    lines.prepend(mark);
    sourceMarks.set(name, mark);
  }

  function placeNode(node, [x, y], label, path) {
    node.classList.add('match-graph-node');
    node.style.setProperty('--graph-x', x + '%');
    node.style.setProperty('--graph-y', y + '%');
    if (x <= 16) node.dataset.labelAlign = 'start';
    if (x >= 82) node.dataset.labelAlign = 'end';
    if (y >= 80) node.dataset.labelSide = 'above';
    const text = document.createElement('span');
    text.textContent = label;
    text.setAttribute('aria-hidden', 'true');
    node.append(text);
    const highlight = active => {
      for (const edge of path) edge.classList.toggle('is-highlighted', active);
    };
    node.addEventListener('pointerenter', () => highlight(true));
    node.addEventListener('focus', () => highlight(true));
    node.addEventListener('pointerleave', () => highlight(node === document.activeElement));
    node.addEventListener('blur', () => highlight(node.matches(':hover')));
    graph.append(node);
  }

  const siteGroups = new Map(groups.map(([name], index) => {
    const section = document.createElement('section');
    const heading = document.createElement('h4');
    heading.textContent = name;
    heading.tabIndex = -1;
    const dots = document.createElement('div');
    dots.className = 'map-dots';
    section.append(heading, dots);
    field.append(section);
    const layout = graphLayouts[index];
    const branchLayer = document.createElementNS(lines.namespaceURI, 'g');
    branchLayer.setAttribute('class', 'match-graph-branch');
    const branch = drawEdge(graphCenter, layout.anchor, branchLayer);
    addSweep(branch, index * 55);
    lines.append(branchLayer);
    const marker = document.createElement('button');
    marker.type = 'button';
    marker.className = 'match-graph-group';
    marker.setAttribute('aria-label', 'See ' + name + ' source checks');
    marker.addEventListener('click', () => {
      heading.focus({ preventScroll: true });
      heading.scrollIntoView({ block: 'nearest' });
    });
    placeNode(marker, layout.anchor, name, [branch]);
    return [name, { section, dots, marker, branch, branchLayer, layout, graphMatches: 0, sourceMarkCount: 0 }];
  }));
  siteGroups.get('Gaming and hobbies').section.after(findings);

  function refreshProgress() {
    const active = [];
    for (const [name, { section, dots, marker, branchLayer }] of siteGroups) {
      const checking = Boolean(dots.querySelector('[data-state="checking"]'));
      section.dataset.active = String(checking);
      marker.dataset.active = String(checking);
      branchLayer.dataset.active = String(checking);
      if (checking) active.push(name);
    }
    progress.textContent = [
      active.length ? 'Checking ' + active.join(', ') : 'Waiting for sources',
      matches.size + (matches.size === 1 ? ' match' : ' matches'),
    ].join(' · ');
  }

  function setSource(name, state, result) {
    const existing = nodes.get(name);
    const cluster = existing?.cluster ?? groups.find(([, categories]) => categories.includes(result?.category))?.[0] ?? groups.at(-1)[0];
    const tag = state === 'found' ? 'a' : ['unavailable', 'candidate'].includes(state) ? 'button' : 'span';
    const node = existing?.node.localName === tag ? existing.node : document.createElement(tag);
    node.className = 'map-node';
    node.dataset.state = state;
    node.title = name + ' · ' + labels[state];
    if (tag !== 'span') node.setAttribute('aria-label', node.title);
    if (tag === 'a') {
      node.href = result.url;
      node.target = '_blank';
      node.rel = 'noopener noreferrer';
      node.setAttribute('aria-label', 'Open ' + name + ' profile in a new tab');
    }
    if (tag === 'button') {
      node.type = 'button';
      node.onclick = () => { detail.textContent = name + ' · ' + (result?.detail ?? labels[state]); };
    }
    if (!existing) siteGroups.get(cluster).dots.append(node);
    else if (existing.node !== node) existing.node.replaceWith(node);
    nodes.set(name, { node, cluster });
    const mark = sourceMarks.get(name);
    if (mark) mark.dataset.state = state;
  }

  for (const { name, category } of [...manifest.primary, ...manifest.extended]) {
    setSource(name, 'queued', { category });
    addSourceMark(name, siteGroups.get(nodes.get(name).cluster));
  }
  root.hidden = false;

  function addGraphMatch(profile, name) {
    const group = siteGroups.get(nodes.get(name).cluster);
    const position = group.layout.profiles[group.graphMatches++];
    if (position) {
      sourceMarks.get(name)?.remove();
      sourceMarks.delete(name);
      const edge = drawEdge(group.layout.anchor, position);
      edge.classList.add('match-graph-result-edge');
      const link = profile.cloneNode();
      link.className = 'match-graph-profile';
      link.setAttribute('aria-label', 'Open ' + name + ' profile in a new tab');
      placeNode(link, position, name + ' ↗', [group.branch, edge]);
      graphMatchCount++;
    }
    if (graphMatchCount < matches.size) {
      graphMore.hidden = false;
      graphMore.textContent = 'See all ' + matches.size + ' matches ↓';
    }
  }

  function update(items) {
    for (const item of items) {
      if (!labels[item.status]) continue;
      if (item.status === 'found' && !/^https?:\/\//i.test(item.url ?? '')) continue;
      if (!nodes.has(item.source) && item.status === 'manual') continue;
      setSource(item.source, item.status, item);
      if (item.status !== 'found' || matches.has(item.source)) continue;
      const entry = document.createElement('li');
      const link = document.createElement('a');
      link.href = item.url;
      link.target = '_blank';
      link.rel = 'noopener noreferrer';
      link.textContent = item.source + ' · @' + username + ' ↗';
      entry.append(link);
      list.append(entry);
      matches.set(item.source, link);
      addGraphMatch(link, item.source);
    }
    refreshProgress();
  }

  return {
    update,
    checking(sites) {
      for (const { name } of sites) setSource(name, 'checking');
      refreshProgress();
    },
    failed(sites, message) {
      for (const { name } of sites) setSource(name, 'unavailable', { detail: message });
      refreshProgress();
    },
    finish(stopped = false, failed = false) {
      findings.dataset.finished = 'true';
      for (const [name, { node }] of nodes) {
        if (['checking', 'queued'].includes(node.dataset.state)) setSource(name, stopped ? 'skipped' : 'unavailable');
      }
      refreshProgress();
      progress.textContent = (stopped ? 'Search stopped' : failed ? 'Search could not finish' : 'Search complete') + ' · ' + matches.size + (matches.size === 1 ? ' match' : ' matches');
      if (!matches.size) {
        const message = stopped ? 'No matches before stopping' : failed ? 'No matches available' : 'No matching profiles returned';
        findings.querySelector('h4').textContent = message;
        graphEmpty.textContent = message;
      }
      if (!matches.size || stopped || failed) return;
      findings.dataset.complete = 'true';
      if (!matchMedia('(prefers-reduced-motion: no-preference)').matches) return;
      for (const [name, link] of [...matches].slice(0, 16)) {
        const origin = nodes.get(name).node.getBoundingClientRect();
        const target = link.getBoundingClientRect();
        const bounds = root.getBoundingClientRect();
        if (target.bottom > list.getBoundingClientRect().bottom) continue;
        const spark = document.createElement('span');
        spark.className = 'map-spark';
        spark.setAttribute('aria-hidden', 'true');
        spark.style.left = origin.left + origin.width / 2 - bounds.left + 'px';
        spark.style.top = origin.top + origin.height / 2 - bounds.top + 'px';
        root.append(spark);
        spark.animate([
          { transform: 'translate(0, 0)', opacity: 1 },
          { transform: `translate(${target.left - origin.left}px, ${target.top - origin.top}px)`, opacity: 0 },
        ], { duration: 260, easing: 'ease-out' }).finished.then(() => spark.remove(), () => spark.remove());
      }
    },
  };
}
