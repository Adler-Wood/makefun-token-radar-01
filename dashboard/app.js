'use strict';

const radar = window.RADAR_DATA;
const byId = (id) => document.getElementById(id);
const ui = {
  board: byId('board'),
  search: byId('search'),
  category: byId('category-filter'),
  chain: byId('chain-filter'),
  sort: byId('sort'),
  watchlist: byId('watchlist-only'),
  watchLabel: byId('watchlist-only').closest('label'),
  candidate: byId('mode-candidate'),
  recorded: byId('mode-recorded'),
  tbody: byId('results'),
  pageCount: byId('page-count'),
  resultCount: byId('result-count'),
  empty: byId('empty-state'),
  previous: byId('previous-page'),
  next: byId('next-page'),
  clear: byId('clear-filters'),
  dialog: byId('protocol-dialog'),
  detail: byId('detail-content'),
  close: byId('close-detail'),
};

const state = { mode: 'candidate', page: 1 };
const PAGE_SIZE = 10;
const number = new Intl.NumberFormat('en-US');
const ratio = new Intl.NumberFormat('en-US', { maximumFractionDigits: 3 });
const compactUsd = new Intl.NumberFormat('en-US', {
  style: 'currency', currency: 'USD', notation: 'compact', maximumFractionDigits: 2,
});
const fullUsd = new Intl.NumberFormat('en-US', {
  style: 'currency', currency: 'USD', maximumFractionDigits: 0,
});
const change = new Intl.NumberFormat('en-US', { maximumFractionDigits: 2, signDisplay: 'exceptZero' });
const collator = new Intl.Collator('en-US');

const available = (value) => typeof value === 'number' && Number.isFinite(value);
const exactMoney = (value) => available(value) ? fullUsd.format(value) : 'Unavailable';
const money = (value) => available(value) ? compactUsd.format(value) : '—';
const multiple = (value) => available(value) ? ratio.format(value) + '×' : '—';
const percent = (value) => available(value) ? change.format(value) + '%' : '—';
const category = (row) => row.category || 'Unreported';

function element(tag, className, ...contents) {
  const node = document.createElement(tag);
  if (className) node.className = className;
  node.append(...contents);
  return node;
}

function tag(label, gold = false) {
  return element('span', gold ? 'tag tag-gold' : 'tag', label);
}

function item(label, value) {
  return element('div', '', element('dt', '', label), element('dd', '', value));
}

function list(items, ordered, className) {
  return element(ordered ? 'ol' : 'ul', className, ...items.map((value) => element('li', '', value)));
}

const sortOptions = [
  ['rank', 'Implied value · high to low'],
  ['market', 'Market cap · high to low'],
  ['tvl', 'TVL · high to low'],
  ['growth', '7d growth · high to low'],
  ['stress', 'Stress floor · high to low'],
  ['name', 'Protocol · A–Z'],
];

function setOptions(select, options, blankLabel) {
  const blank = blankLabel ? [new Option(blankLabel, '')] : [];
  select.replaceChildren(...blank, ...options.map(([value, label]) => new Option(label, value)));
}

function rowsForMode() {
  return radar.rows.filter((row) => row.status === state.mode);
}

function compareNumber(a, b) {
  if (!available(a)) return available(b) ? 1 : 0;
  if (!available(b)) return -1;
  return b - a;
}

function compareRows(a, b) {
  const sort = ui.sort.value;
  const fields = { tvl: 'tvl_usd', growth: 'change_7d', market: 'mcap_usd', stress: 'low_usd' };
  if (sort === 'name') return collator.compare(a.name, b.name) || collator.compare(a.slug, b.slug);
  const difference = sort === 'rank' ? a.rank - b.rank : compareNumber(a[fields[sort]], b[fields[sort]]);
  return difference || (state.mode === 'candidate' ? a.rank - b.rank : collator.compare(a.slug, b.slug));
}

function activeFilters() {
  return Boolean(ui.search.value.trim() || ui.category.value || ui.chain.value || ui.watchlist.checked);
}

function filterRows(rows) {
  const terms = ui.search.value.toLowerCase().trim().split(/\s+/).filter(Boolean);
  return rows.filter((row) => {
    const searchText = [row.name, row.slug, row.ticker, row.gecko_id].filter(Boolean).join(' ').toLowerCase();
    return terms.every((term) => searchText.includes(term))
      && (!ui.category.value || ui.category.value === category(row))
      && (!ui.chain.value || (row.chains || []).includes(ui.chain.value))
      && (!ui.watchlist.checked || row.watchlist);
  }).sort(compareRows);
}

function rankBadge(row) {
  const cell = element('td', row.rank && row.rank <= 3 ? 'rank-cell rank-top' : 'rank-cell',
    row.rank ? '#' + row.rank : '—');
  cell.hidden = state.mode === 'recorded';
  return cell;
}

function moneyCell(value, emphasized = false) {
  const cssClass = 'numeric' + (emphasized ? ' value-cell' : '') + (available(value) ? '' : ' cell-muted');
  const cell = element('td', cssClass, money(value));
  cell.title = exactMoney(value);
  return cell;
}

function growthClass(value) {
  if (!available(value)) return 'cell-muted';
  if (value > 0) return 'growth-positive';
  if (value < 0) return 'growth-negative';
  return '';
}

function stressTrack(row, extraClass = '') {
  const span = row.high_usd - row.low_usd;
  const position = span > 0 ? 100 * (row.implied_value_usd - row.low_usd) / span : 50;
  const track = element('span', 'band-track ' + extraClass, element('i', 'band-marker'));
  track.style.setProperty('--base', Math.min(100, Math.max(0, position)) + '%');
  track.setAttribute('aria-hidden', 'true');
  return track;
}

function stressCell(row) {
  if (!available(row.low_usd) || !available(row.high_usd)) {
    return element('td', 'range-cell cell-muted', 'Unavailable');
  }
  const values = element('span', 'table-band-values', money(row.low_usd) + ' – ' + money(row.high_usd));
  const cell = element('td', 'range-cell', element('div', 'table-band', values, stressTrack(row)));
  cell.title = exactMoney(row.low_usd) + ' to ' + exactMoney(row.high_usd);
  return cell;
}

function openButton(row, arrow = false) {
  const button = element('button', arrow ? 'detail-arrow' : 'row-open', arrow ? '↗' : row.name);
  button.type = 'button';
  button.dataset.slug = row.slug;
  button.setAttribute('aria-label', 'Open detail for ' + row.name);
  if (arrow) button.tabIndex = -1;
  return button;
}

function tableRow(row) {
  const title = element('div', 'protocol-name', openButton(row));
  if (row.watchlist) title.append(tag('Watchlist'));
  if (row.identity_note) {
    const identity = tag('Identity check', true);
    identity.title = row.identity_note;
    title.append(identity);
  }
  const chains = row.chains || [];
  const subtitle = [row.ticker, category(row), chains[0], chains.length > 1 ? '+' + (chains.length - 1) : '']
    .filter(Boolean).join(' · ');
  const protocol = element('td', '', title, element('span', 'protocol-meta', subtitle));
  const growth = element('td', 'numeric ' + growthClass(row.change_7d), percent(row.change_7d));
  if (!available(row.change_7d)) growth.title = 'Seven-day TVL change unavailable in the snapshot';
  const value = state.mode === 'candidate' ? row.implied_value_usd : row.mcap_usd;
  const range = state.mode === 'candidate' ? stressCell(row)
    : element('td', 'recorded-status', available(row.mcap_usd) ? 'Recorded market cap' : 'Market cap unreported');
  const line = element('tr', '', rankBadge(row), protocol, moneyCell(row.tvl_usd), growth, moneyCell(value, true),
    range, element('td', 'detail-col', openButton(row, true)));
  line.dataset.slug = row.slug;
  return line;
}

function renderBoard() {
  const rows = filterRows(rowsForMode());
  const pageTotal = Math.max(1, Math.ceil(rows.length / PAGE_SIZE));
  state.page = Math.min(pageTotal, Math.max(1, state.page));
  const start = (state.page - 1) * PAGE_SIZE;
  const end = Math.min(start + PAGE_SIZE, rows.length);
  const label = state.mode === 'candidate' ? 'candidates' : 'recorded protocols';
  ui.tbody.replaceChildren(...rows.slice(start, end).map(tableRow));
  ui.empty.hidden = rows.length > 0;
  ui.previous.disabled = state.page <= 1;
  ui.next.disabled = state.page >= pageTotal;
  ui.clear.hidden = !activeFilters();
  ui.resultCount.textContent = rows.length
    ? number.format(start + 1) + '–' + number.format(end) + ' of ' + number.format(rows.length) + ' ' + label
    : '0 ' + label;
  ui.pageCount.textContent = state.page + ' / ' + pageTotal;
}

function changeView(mode) {
  state.mode = mode;
  state.page = 1;
  const candidates = mode === 'candidate';
  ui.candidate.setAttribute('aria-pressed', String(candidates));
  ui.recorded.setAttribute('aria-pressed', String(!candidates));
  ui.watchLabel.hidden = !candidates;
  ui.watchlist.checked = false;
  byId('board-title').textContent = candidates ? 'Candidate rankings' : 'Recorded-token reference';
  byId('view-description').textContent = candidates
    ? 'Ranked by conditional launch value. Stress bands show alternative valuation assumptions.'
    : 'Existing token identifiers in the snapshot. Market cap reflects the snapshot where reported.';
  byId('heading-value').textContent = candidates ? 'Implied value' : 'Market cap';
  byId('heading-range').textContent = candidates ? 'Stress range' : 'Data status';
  byId('heading-rank').hidden = !candidates;
  byId('table-caption').textContent = candidates ? 'Protocols with no token recorded' : 'Protocols with a token recorded';
  const rows = rowsForMode();
  const categories = [...new Set(rows.map(category))].sort(collator.compare);
  const chains = [...new Set(rows.flatMap((row) => row.chains || []))].sort(collator.compare);
  const sorts = sortOptions.filter(([key]) => candidates ? key !== 'market' : key !== 'rank' && key !== 'stress');
  setOptions(ui.category, categories.map((value) => [value, value]), 'All categories');
  setOptions(ui.chain, chains.map((value) => [value, value]), 'All chains');
  setOptions(ui.sort, sorts);
  renderBoard();
}

function detailSection(title, ...children) {
  return element('section', 'detail-section', element('h3', '', title), ...children);
}

function showMetrics(row) {
  const model = row.valuation;
  const age = model && available(model.age_days) ? number.format(model.age_days) + ' days' : '';
  const fourthLabel = model ? 'Time since tracking' : 'Token symbol';
  const fourthValue = model ? age || 'Unavailable' : row.ticker || 'Unavailable';
  return element('dl', 'metric-strip',
    item('Snapshot TVL', money(row.tvl_usd)), item('7d TVL change', available(row.change_7d) ? percent(row.change_7d) : 'Unavailable'),
    item('Tracked since', row.listed_at || 'Unavailable'), item(fourthLabel, fourthValue));
}

function peerSources(model) {
  const count = available(model.peer_count) ? number.format(model.peer_count) + ' usable peers' : 'Peer count unavailable';
  const represented = model.peer_group ? model.peer_group + ' · ' + count : count;
  const peers = model.peers || [];
  const examples = peers.slice(0, 3).map((peer) => peer.name + ' · ' + multiple(peer.ratio));
  const peerDetails = peers.map((peer) => peer.name + ' · ' + multiple(peer.ratio) + ' · ' +
    money(peer.mcap_usd) + ' market cap / ' + money(peer.tvl_usd) + ' TVL');
  const complete = element('details', 'peer-details', element('summary', '', 'All ' + peers.length + ' comparables'),
    list(peerDetails, false, 'peer-list'));
  const peerRange = available(model.market_low_multiple) && available(model.market_high_multiple)
    ? 'Market multiple range ' + multiple(model.market_low_multiple) + '–' + multiple(model.market_high_multiple)
    : 'Market multiple range unavailable';
  return detailSection('Valuation evidence', element('p', '', represented), element('p', '', peerRange),
    list(examples, false, 'peer-list'), complete);
}

function stressScenario(row) {
  const points = element('dl', 'scenario-points',
    item('Low', money(row.low_usd)), item('Base', money(row.implied_value_usd)), item('High', money(row.high_usd)));
  if (!available(row.low_usd) || !available(row.high_usd)) {
    return detailSection('Stress scenarios', element('p', '', 'Scenario endpoints unavailable for this protocol.'));
  }
  const model = row.valuation;
  const assumptions = (tvl, evidence) => multiple(tvl) + ' TVL · ' + multiple(evidence) + ' evidence';
  return detailSection('Stress scenarios', points, stressTrack(row, 'scenario-track'),
    element('p', '', 'Low · 25th-percentile peer ratio · ' + assumptions(model.low_tvl_factor, model.low_evidence_factor)),
    element('p', '', 'High · 75th-percentile peer ratio · ' + assumptions(model.high_tvl_factor, model.high_evidence_factor)),
    element('p', '', 'Growth and tracking-age adjustments are held fixed.'));
}

function addNeighbor(context, label, neighbor) {
  if (!neighbor) return;
  if (context.childNodes.length > 0) context.append(' · ');
  const value = '#' + neighbor.rank + ' ' + neighbor.name + ' ' + money(neighbor.implied_value_usd);
  const link = element('button', 'rank-link', value);
  link.type = 'button';
  link.dataset.neighbor = neighbor.slug;
  link.setAttribute('aria-label', label + ': ' + value);
  context.append(link);
}

function showFormula(row, ranks) {
  const model = row.valuation;
  const formula = element('dl', 'formula', item('Snapshot TVL', money(row.tvl_usd)), item('Peer cap / TVL', multiple(model.multiple)),
    item('7d adjustment', multiple(model.growth_factor)), item('Age adjustment', multiple(model.age_factor)));
  const note = element('p', 'formula-note', 'Base case ' + exactMoney(row.implied_value_usd) + '. Displayed inputs are rounded.');
  const context = element('p', 'valuation-context');
  addNeighbor(context, 'Next larger candidate', ranks.get(row.rank - 1));
  addNeighbor(context, 'Next smaller candidate', ranks.get(row.rank + 1));
  return detailSection('Why this rank', formula, note, context);
}

function showRecordedEvidence(row) {
  const lines = [];
  if (row.ticker) lines.push('Snapshot symbol: ' + row.ticker);
  if (row.gecko_id) lines.push('Snapshot CoinGecko identifier: ' + row.gecko_id);
  return detailSection('Recorded-token evidence', list(lines, false, 'detail-list'),
    element('p', 'detail-subheading', 'Recorded protocols stay outside the candidate ranking. Comparable-market analysis uses eligible observations with reported market cap.'));
}

function detailHeader(row) {
  const snapshotValue = row.status === 'candidate' ? row.implied_value_usd : row.mcap_usd;
  const valueCaption = row.status === 'candidate' ? 'Base implied value · USD' : 'Snapshot market cap · USD';
  const statusTags = element('div', 'detail-tags');
  statusTags.append(tag(row.rank ? 'Rank #' + row.rank : 'Token recorded'));
  if (row.watchlist) statusTags.append(tag('Official watchlist', true));
  if (row.confidence) statusTags.append(tag(row.confidence));
  const chains = (row.chains || []).join(', ') || 'Chains unreported';
  const title = element('h2', '', row.name);
  title.id = 'detail-title';
  const snapshot = element('span', 'value' + (available(snapshotValue) ? '' : ' value-unavailable'),
    available(snapshotValue) ? money(snapshotValue) : 'Unavailable');
  return element('div', 'detail-header',
    element('div', '', statusTags, title, element('p', 'detail-caption', category(row) + ' · ' + chains)),
    element('div', 'detail-value', element('span', 'caption', valueCaption), snapshot));
}

function renderDetails(row, ranks) {
  const dataNotes = [...(row.missing || []), ...((row.valuation && row.valuation.notes) || [])];
  const record = element('p', 'detail-status', row.eligibility || (row.status === 'candidate' ? 'No token recorded in the snapshot.' : 'Token recorded in the snapshot.'));
  const nodes = [detailHeader(row), record, showMetrics(row)];
  if (row.valuation) {
    nodes.push(showFormula(row, ranks), element('div', 'detail-columns', stressScenario(row), peerSources(row.valuation)));
  } else {
    nodes.push(showRecordedEvidence(row));
  }
  if (row.farm_steps && row.farm_steps.length) {
    nodes.push(detailSection('Zero-spend research steps', list(row.farm_steps, true, 'farm-list')));
  }
  if (dataNotes.length) nodes.push(detailSection('Data limits', list(dataNotes, false, 'detail-list')));
  const source = element('p', '', 'Data as of ' + radar.as_of + ' UTC.');
  source.className = 'detail-status';
  nodes.push(source);
  ui.detail.replaceChildren(...nodes);
  ui.dialog.scrollTop = 0;
}

function initialize() {
  const time = byId('snapshot-date');
  time.dateTime = radar.as_of;
  time.textContent = radar.as_of;
  const covered = radar.rows.filter((row) => row.status === 'candidate' && row.watchlist).length;
  byId('stat-watchlist').textContent = number.format(covered) + ' / ' + number.format(radar.watchlist_size);
  byId('stat-candidates').textContent = number.format(radar.early_size);
  byId('stat-recorded').textContent = number.format(radar.live_size);
  byId('stat-universe').textContent = number.format(radar.total_size);
  byId('stat-excluded').textContent = number.format(radar.excluded_size) + ' screened out';
  byId('methodology-notes').replaceChildren(...radar.methodology.map((line) => element('li', '', line)));
  byId('source-text').textContent = radar.source;

  const changeInputs = () => {
    state.page = 1;
    renderBoard();
  };
  ui.search.addEventListener('input', changeInputs);
  for (const input of [ui.category, ui.chain, ui.sort, ui.watchlist]) input.addEventListener('change', changeInputs);
  ui.clear.addEventListener('click', () => {
    ui.search.value = '';
    ui.category.value = '';
    ui.chain.value = '';
    ui.watchlist.checked = false;
    changeInputs();
    ui.search.focus();
  });
  ui.previous.addEventListener('click', () => { state.page -= 1; renderBoard(); });
  ui.next.addEventListener('click', () => { state.page += 1; renderBoard(); });
  ui.candidate.addEventListener('click', () => changeView('candidate'));
  ui.recorded.addEventListener('click', () => changeView('recorded'));

  const protocols = new Map(radar.rows.map((row) => [row.slug, row]));
  const ranks = new Map(radar.rows.filter((row) => row.rank).map((row) => [row.rank, row]));
  ui.tbody.addEventListener('click', (event) => {
    const button = event.target.closest('button[data-slug]');
    if (!button) return;
    renderDetails(protocols.get(button.dataset.slug), ranks);
    ui.dialog.showModal();
    ui.close.focus({ preventScroll: true });
  });
  ui.detail.addEventListener('click', (event) => {
    const button = event.target.closest('button[data-neighbor]');
    if (!button) return;
    renderDetails(protocols.get(button.dataset.neighbor), ranks);
    ui.close.focus({ preventScroll: true });
  });
  ui.close.addEventListener('click', () => ui.dialog.close());
  ui.dialog.addEventListener('click', (event) => {
    if (event.target !== ui.dialog) return;
    const bounds = ui.dialog.getBoundingClientRect();
    if (event.clientX < bounds.left) ui.dialog.close();
  });
  changeView('candidate');
  ui.board.setAttribute('aria-busy', 'false');
}

if (radar && Array.isArray(radar.rows)) {
  initialize();
} else {
  byId('load-error').hidden = false;
  ui.board.setAttribute('aria-busy', 'false');
}
