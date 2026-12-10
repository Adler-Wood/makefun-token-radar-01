type Protocol = {
  slug: string;
  name: string;
  category: string | null;
  chains: string[];
  tvl_usd: number;
  change_7d: number | null;
  mcap_usd: number | null;
  listed_at: string | null;
  gecko_id: string | null;
  symbol: string | null;
};

type Snapshot = {
  as_of: string;
  source: string;
  floor_usd: number;
  protocols: Protocol[];
  watchlist: string[];
};

type Peer = {
  name: string;
  slug: string;
  category: string | null;
  tvl_usd: number;
  mcap_usd: number;
  ratio: number;
};

type Valuation = {
  peer_group: string;
  peer_count: number;
  multiple: number;
  market_low_multiple: number;
  market_high_multiple: number;
  growth_factor: number;
  age_factor: number;
  age_days: number | null;
  low_tvl_factor: number;
  high_tvl_factor: number;
  low_evidence_factor: number;
  high_evidence_factor: number;
  peers: Peer[];
  notes: string[];
};

type RadarRow = Omit<Protocol, 'symbol'> & {
  ticker: string | null;
  status: 'candidate' | 'recorded';
  watchlist: boolean;
  rank: number | null;
  implied_value_usd: number | null;
  low_usd: number | null;
  high_usd: number | null;
  confidence: string;
  missing: string[];
  eligibility: string;
  identity_note: string | null;
  farm_steps: string[];
  valuation: Valuation | null;
};

type RankedRow = RadarRow & {
  status: 'candidate';
  rank: number;
  implied_value_usd: number;
  low_usd: number;
  high_usd: number;
  valuation: Valuation;
};

type BoardRow = Pick<RankedRow, 'slug' | 'name' | 'rank' | 'implied_value_usd' | 'farm_steps'>;

const DAY = 86_400_000;
const MAX_VALUE = 100_000_000_000_000;
const NON_STANDALONE = new Set([
  'Bridge', 'Canonical Bridge', 'Cross Chain Bridge', 'Liquid Staking', 'Liquid Restaking',
  'Restaked BTC', 'Anchor BTC', 'Decentralized BTC', 'Stablecoin Wrapper', 'CEX',
]);
const PRODUCT_NAME = /\b(?:wrapped|wrapper|staked|staking|bridged|pegged|restaked|synthetic)\b|^(?:Binance|Coinbase|Bybit|Kraken|Bitget|OKX|Bitfinex|Gemini|WBTC|USDT0)\b/i;
const VERSION_SUFFIX = /[\s-](?:v(?:ersion)?\s*\d+(?:\.\d+)*|\d+\.\d+(?:\.\d+)*)$/i;
const FAMILIES = [
  { name: 'Capital allocation', categories: ['Risk Curators', 'Onchain Capital Allocator', 'Yield', 'Yield Aggregator', 'Farm', 'Basis Trading', 'Indexes', 'Leveraged Farming'] },
  { name: 'Credit and collateral', categories: ['Lending', 'Uncollateralized Lending', 'CDP', 'CDP Manager', 'Collateral Markets', 'Collateral Management', 'RWA', 'Stablecoin Issuer', 'Dual-Token Stablecoin', 'Algo-Stables'] },
  { name: 'Trading and markets', categories: ['Dexs', 'Liquidity Manager', 'Derivatives', 'Synthetics', 'Interest Rate Derivatives', 'Options', 'Options Vault', 'Prediction Market', 'OTC Marketplace', 'NFT Marketplace'] },
  { name: 'Networks and settlement', categories: ['Chain', 'Payments', 'Restaking', 'Staking Pool', 'Privacy', 'CeDeFi', 'Crypto Card Issuer'] },
  { name: 'Incentives and issuance', categories: ['Governance Incentives', 'Token Locker', 'Launchpad', 'Insurance', 'Reserve Currency'] },
];
const METHODOLOGY = [
  'Coverage · Every official watchlist name is ranked. Below the watchlist floor, visible wrapper, exchange, version and related-brand flags are screened out. DefiLlama parent data is absent from the snapshot outside the official watchlist screen.',
  'Peer value · Market cap divided by TVL, using positive-cap recorded tokens after visible product screens and duplicate asset removal. Use five to nine peers closest by log TVL: same category within 8×, related sector within 12×, or a broad size fallback. Prefer CoinGecko-backed rows, then higher TVL, when duplicate identifiers occur.',
  'Base value · TVL × median peer ratio × growth factor × listing-age factor, rounded to USD. Growth is 1 + 0.20 × tanh(seven-day TVL change in percentage points / 25). Listing age is 0.90 to 1.00 over the first 540 days of tracking. Missing inputs are neutral.',
  'Stress cases · The peer 25th and 75th percentiles replace the median, and TVL moves −20% and +20%. A wider factor of 0.85 / 1.15 applies if evidence is limited, otherwise 0.95 / 1.05. These are sensitivity cases, neither probabilities nor confidence intervals.',
  'Interpretation · Conditional circulating-value proxy if a separate token exists and trades comparably. FDV, token rights, circulating supply, revenue, allocation and launch odds are unavailable. A comparison is not a payout or return estimate.',
];

const byText = (a: string, b: string) => a < b ? -1 : a > b ? 1 : 0;
const asDate = (s: string) => Date.parse(s + 'T00:00:00Z');
const isDay = (x: unknown): x is string => typeof x === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(x)
  && Number.isFinite(asDate(x)) && new Date(asDate(x)).toISOString().slice(0, 10) === x;
const hasText = (x: unknown): x is string => typeof x === 'string' && x.trim().length > 0;
const nullableText = (x: unknown) => x === null || hasText(x);
const whole = (x: unknown): x is number => typeof x === 'number' && Number.isSafeInteger(x);
const capKnown = (p: Protocol): p is Protocol & { mcap_usd: number } => p.mcap_usd !== null && p.mcap_usd > 0;
const tokenRecorded = (p: Protocol) => p.symbol !== null || p.gecko_id !== null || capKnown(p);

export function parseSnapshot(raw: string): Snapshot {
  const snapshot = JSON.parse(raw) as Snapshot;
  if (!snapshot || !isDay(snapshot.as_of) || !hasText(snapshot.source) ||
      !whole(snapshot.floor_usd) || snapshot.floor_usd <= 0 ||
      !Array.isArray(snapshot.protocols) || !Array.isArray(snapshot.watchlist)) {
    throw new Error('Invalid snapshot header');
  }
  const protocols = new Map<string, Protocol>();
  for (const p of snapshot.protocols) {
    if (!p || !hasText(p.slug) || !/^\S{1,128}$/.test(p.slug) || !hasText(p.name) || protocols.has(p.slug) ||
        !nullableText(p.category) || !Array.isArray(p.chains) || !p.chains.every(hasText) ||
        !whole(p.tvl_usd) || p.tvl_usd <= 0 ||
        (p.change_7d !== null && !Number.isFinite(p.change_7d)) ||
        (p.mcap_usd !== null && (!whole(p.mcap_usd) || p.mcap_usd < -1)) ||
        (p.listed_at !== null && !isDay(p.listed_at)) || !nullableText(p.gecko_id) || !nullableText(p.symbol)) {
      throw new Error('Invalid or repeated protocol: ' + (p?.slug ?? 'missing slug'));
    }
    protocols.set(p.slug, p);
  }
  const watched = new Set<string>();
  for (const slug of snapshot.watchlist) {
    const p = protocols.get(slug);
    if (!p || watched.has(slug) || tokenRecorded(p) || p.tvl_usd < snapshot.floor_usd) {
      throw new Error('Invalid official watchlist member: ' + slug);
    }
    watched.add(slug);
  }
  return snapshot;
}

function visibleProduct(p: Protocol) {
  return NON_STANDALONE.has(p.category ?? '') || PRODUCT_NAME.test(p.name) || VERSION_SUFFIX.test(p.name);
}

function relatedRecordedBrand(slug: string, recordedSlugs: Set<string>) {
  const terms = slug.split('-');
  return terms.some((_, index) => {
    const prefix = terms.slice(0, index).join('-');
    return prefix.length >= 4 && recordedSlugs.has(prefix);
  });
}

function peerUniverse(recorded: Protocol[]): Peer[] {
  const priced = recorded.filter(capKnown).filter(p => !visibleProduct(p)).sort((a, b) =>
    Number(b.gecko_id !== null) - Number(a.gecko_id !== null) ||
    b.tvl_usd - a.tvl_usd || byText(a.slug, b.slug),
  );
  const geckos = new Set<string>();
  const symbols = new Set<string>();
  const peers: Peer[] = [];
  for (const p of priced) {
    const id = p.gecko_id?.toLowerCase();
    const ticker = p.symbol?.toUpperCase();
    if ((id && geckos.has(id)) || (ticker && symbols.has(ticker))) continue;
    if (id) geckos.add(id);
    if (ticker) symbols.add(ticker);
    peers.push({ name: p.name, slug: p.slug, category: p.category, tvl_usd: p.tvl_usd,
      mcap_usd: p.mcap_usd, ratio: p.mcap_usd / p.tvl_usd });
  }
  if (peers.length < 5) throw new Error('The sealed snapshot provides fewer than five comparable tokens');
  return peers;
}

function peerGroup(p: Protocol, universe: Peer[]) {
  const ratioDistance = (peer: Peer) => Math.abs(Math.log(peer.tvl_usd / p.tvl_usd));
  const nearest = universe.slice().sort((a, b) => ratioDistance(a) - ratioDistance(b) || byText(a.slug, b.slug));
  const exact = nearest.filter(peer => p.category && peer.category === p.category && ratioDistance(peer) <= Math.log(8));
  if (exact.length >= 5) return { description: 'Same category · ' + p.category, level: 'category', peers: exact.slice(0, 9) };
  const family = FAMILIES.find(group => group.categories.includes(p.category ?? ''));
  const related = family ? nearest.filter(peer =>
    family.categories.includes(peer.category ?? '') && ratioDistance(peer) <= Math.log(12),
  ) : [];
  if (related.length >= 5) return { description: 'Related sector · ' + family?.name, level: 'sector', peers: related.slice(0, 9) };
  return { description: 'Cross-sector · closest by TVL', level: 'broad', peers: nearest.slice(0, 9) };
}

function quantile(sorted: number[], p: number) {
  const index = (sorted.length - 1) * p;
  const lower = Math.floor(index);
  return sorted[lower] + (sorted[Math.ceil(index)] - sorted[lower]) * (index - lower);
}

function researchSurface(category: string | null): [string, string] {
  switch (category) {
    case 'Risk Curators': return ['curator-labelled vault', 'operator, collateral caps, bad-debt history and withdrawal queue'];
    case 'Onchain Capital Allocator': return ['allocator mandate or vault', 'strategy exposure, manager fees, rebalance permissions and exit queue'];
    case 'Basis Trading': return ['strategy and market disclosure', 'funding assumptions, venue exposure, unwind time and fee schedule'];
    case 'RWA': return ['product disclosures and asset register', 'issuer, permitted jurisdictions, transfer restrictions and redemption window'];
    case 'Lending':
    case 'Uncollateralized Lending': return ['market registry', 'available collateral, borrow and supply caps, liquidation rules and bad debt'];
    case 'CDP':
    case 'CDP Manager':
    case 'Collateral Markets':
    case 'Collateral Management': return ['collateral market registry', 'eligible assets, liquidation threshold, borrow fee and existing receipt tokens'];
    case 'Dexs':
    case 'Liquidity Manager': return ['pool or market directory', 'pair contracts, fee tier, TVL definition and any documented campaign eligibility'];
    case 'Derivatives':
    case 'Options':
    case 'Options Vault':
    case 'Interest Rate Derivatives': return ['market specifications', 'collateral, margin rules, funding or settlement terms and any incentive criteria'];
    case 'Yield':
    case 'Yield Aggregator':
    case 'Farm':
    case 'Leveraged Farming': return ['vault or strategy directory', 'source of yield, asset exposure, fees and withdrawal restrictions'];
    case 'Chain': return ['network and deployment registry', 'native asset or fee token, public activity measures and official ecosystem activity rules'];
    case 'Payments': return ['public network or product documentation', 'settlement asset, custody, fees and any published pilot rules'];
    case 'Restaking':
    case 'Staking Pool':
    case 'Liquid Staking':
    case 'Liquid Restaking': return ['pool and operator registry', 'underlying asset, slashing exposure, fee share and unbonding window'];
    case 'Insurance': return ['coverage and claims documentation', 'covered risks, capacity, exclusions and claims timetable'];
    case 'Prediction Market': return ['public market rules', 'settlement source, fee rules, regional limits and incentive terms'];
    case 'Bridge':
    case 'Canonical Bridge':
    case 'Cross Chain Bridge': return ['route registry', 'source and destination chains, official bridge contracts, custody and settlement fees'];
    case 'Governance Incentives': return ['public proposals or incentives archive', 'proposal date, eligible activity, incentive funding and any sunset'];
    case 'Stablecoin Wrapper': return ['base asset and wrapper documentation', 'underlying issuer, contract ownership, conversion rules and redemption restrictions'];
    default: return ['product registry or public documentation', 'live contracts, asset issuer, program eligibility and exit terms'];
  }
}

const WATCHLIST_IDENTITY_CHECKS = new Map([
  ['usdd', 'Distinguish the stablecoin and its issuer from any independent governance or incentive token.'],
  ['bittensor-dtao', 'Distinguish network and subnet assets from a separate token for the exact ranked protocol.'],
  ['lightning-network', 'Verify whether the network, a wallet provider or another service actually issued the offer.'],
  ['mezo-earn', 'Separate any network asset and receipt token from a token for the earn product itself.'],
  ['plume-vaults', 'Separate any network asset and vault receipt from a token for the ranked vault product.'],
  ['saturn', 'Distinguish the underlying stablecoin and wrapper receipt from a standalone governance or incentive token.'],
  ['symbiotic', 'Distinguish collateral or receipt tokens from a token for the exact ranked protocol.'],
]);

const ISSUANCE_CATEGORIES = new Set(['CDP', 'CDP Manager', 'Stablecoin Issuer', 'Stablecoin Wrapper', 'Dual-Token Stablecoin', 'Algo-Stables']);

function separateTokenCheck(p: Protocol) {
  return WATCHLIST_IDENTITY_CHECKS.get(p.slug) ??
    (ISSUANCE_CATEGORIES.has(p.category ?? '') ? 'Check whether the issued or receipt asset is distinct from an independent governance or incentive token.' : null);
}

function farmPlan(p: Protocol, recorded: boolean): string[] {
  const [surface, evidence] = researchSurface(p.category);
  const network = p.chains.length ? ' on ' + p.chains[0] : '';
  const token = p.symbol ?? p.gecko_id ?? 'the recorded token';
  const tokenCheck = separateTokenCheck(p);
  const checks = [
    '4 min · $0 · Look up ' + p.name + ' (' + p.slug + ') by name in DefiLlama. Cross-check the deployment' + network +
      ' against project docs if available. Save a dated reference before treating any result as the same protocol.',
    '6 min · $0 · If ' + p.name + ' publishes a ' + surface + ', read it' + network + ' and record ' + evidence +
      '. Enter “unverified” where the documentation is missing.',
    recorded
      ? '4 min · $0 · Check whether public governance or incentive terms cite ' + token + '. Record the issuer, eligible action, cutoff and fee terms if published. Do not connect a wallet or claim anything.'
      : '4 min · $0 · Search official updates from ' + p.name + ' for points, token or incentive terms. Save any activity requirement, cutoff and documented costs. Keep eligibility as unverified without dated terms.',
  ];
  if (!recorded && tokenCheck) checks.push('3 min · $0 · ' + tokenCheck + ' Leave any unverified link out of the launch case.');
  checks.push('3 min in 7 days · $0 · Recheck your dated notes for ' + p.name +
    '. If identity or eligibility is still uncertain, keep it on watch only. Leave deposits, approvals and transactions out of this plan.');
  return checks;
}

function displayFields(p: Protocol) {
  return {
    slug: p.slug, name: p.name, category: p.category, chains: p.chains, tvl_usd: p.tvl_usd,
    change_7d: p.change_7d, listed_at: p.listed_at, ticker: p.symbol, gecko_id: p.gecko_id,
    // The frozen input uses -1 once for an unavailable cap. Preserve that as missing in the UI.
    mcap_usd: capKnown(p) ? p.mcap_usd : null,
  };
}

function commonMissing(p: Protocol) {
  const items: string[] = [];
  if (p.change_7d === null) items.push('7-day TVL change');
  if (p.listed_at === null) items.push('DefiLlama tracking date');
  if (!p.chains.length) items.push('Snapshot chains');
  if (!p.category) items.push('Category');
  return items;
}

function valueCandidate(p: Protocol, onWatchlist: boolean, snapshot: Snapshot, peers: Peer[]): RankedRow {
  const group = peerGroup(p, peers);
  const ratios = group.peers.map(peer => peer.ratio).sort((a, b) => a - b);
  const multiple = quantile(ratios, 0.5);
  const marketLow = quantile(ratios, 0.25);
  const marketHigh = quantile(ratios, 0.75);
  const age = p.listed_at === null || p.listed_at > snapshot.as_of ? null : (asDate(snapshot.as_of) - asDate(p.listed_at)) / DAY;
  const growth = p.change_7d === null ? 1 : 1 + 0.2 * Math.tanh(p.change_7d / 25);
  const maturity = age === null ? 1 : 0.90 + 0.10 * Math.min(age / 540, 1);
  const identityCheck = separateTokenCheck(p);
  const limited = !onWatchlist || group.level === 'broad' || p.change_7d === null || age === null || identityCheck !== null;
  const lowTvl = 0.8;
  const highTvl = 1.2;
  const lowEvidence = limited ? 0.85 : 0.95;
  const highEvidence = limited ? 1.15 : 1.05;
  const dollars = (ratio: number, tvlFactor: number, evidenceFactor: number) =>
    Math.max(1, Math.min(MAX_VALUE, Math.round(p.tvl_usd * ratio * growth * maturity * tvlFactor * evidenceFactor)));

  const missing = [...commonMissing(p), 'Recorded token identifier', 'Circulating market cap'];
  if (!onWatchlist) missing.push('Parent-protocol field');
  if (p.listed_at !== null && age === null) missing.push('Tracking age at snapshot date');
  if (identityCheck) missing.push('Independent token versus listed product');
  const eligibility = onWatchlist
    ? 'The official watchlist kept this protocol after its parent and product screen. The snapshot records no token identifier.'
    : 'Below the official floor and passes the visible product screen. The snapshot records no token identifier. Parent status cannot be verified here.';

  return {
    ...displayFields(p),
    status: 'candidate',
    watchlist: onWatchlist,
    rank: 0,
    implied_value_usd: dollars(multiple, 1, 1),
    low_usd: dollars(marketLow, lowTvl, lowEvidence),
    high_usd: dollars(marketHigh, highTvl, highEvidence),
    confidence: limited ? 'Limited' : group.level === 'category' ? 'Stronger' : 'Moderate',
    missing,
    eligibility: identityCheck ? eligibility + ' ' + identityCheck : eligibility,
    identity_note: identityCheck,
    farm_steps: farmPlan(p, false),
    valuation: {
      peer_group: group.description, peer_count: group.peers.length, multiple, market_low_multiple: marketLow,
      market_high_multiple: marketHigh, growth_factor: growth, age_factor: maturity, age_days: age,
      low_tvl_factor: lowTvl, high_tvl_factor: highTvl, low_evidence_factor: lowEvidence, high_evidence_factor: highEvidence,
      peers: group.peers,
      notes: [
        group.level === 'category' ? 'Five or more size-near token peers in the snapshot category.'
          : group.level === 'sector' ? 'Fewer than five comparable category peers; related sectors supply the multiple.'
          : 'Category and sector screens were sparse; closest TVL peers across sectors supply the multiple.',
        p.change_7d === null ? 'Seven-day TVL change unavailable; growth factor set to 1.00.' : 'Recent TVL movement has a bounded effect.',
        age === null ? 'Tracking age unavailable; age factor set to 1.00.' : 'Age measures DefiLlama tracking time, a proxy for observable history.',
        limited ? 'The stress band widens for sparse peers, incomplete inputs or unresolved token identity.' : 'The stress band uses peer dispersion and a common TVL shock.',
        ...(identityCheck ? [identityCheck + (onWatchlist ? ' Retained because it is on the official watchlist.' : '')] : []),
      ],
    },
  };
}

function recordedRow(p: Protocol): RadarRow {
  return {
    ...displayFields(p), status: 'recorded', watchlist: false, rank: null, implied_value_usd: null,
    low_usd: null, high_usd: null, confidence: capKnown(p) ? 'Market cap reported' : 'Market cap unavailable',
    missing: [...commonMissing(p), ...(capKnown(p) ? [] : ['Circulating market cap']), ...(p.symbol ? [] : ['Ticker']),
      ...(p.gecko_id ? [] : ['CoinGecko ID'])],
    eligibility: 'The snapshot carries a token identifier or market-cap observation. This protocol sits outside the launch ranking.',
    identity_note: null,
    farm_steps: farmPlan(p, true), valuation: null,
  };
}

export function buildRadar(snapshot: Snapshot) {
  const watchlist = new Set(snapshot.watchlist);
  const recorded = snapshot.protocols.filter(tokenRecorded);
  const recordedSlugs = new Set(recorded.map(p => p.slug));
  const peers = peerUniverse(recorded);
  const candidates = snapshot.protocols.filter(p => watchlist.has(p.slug) ||
    (!tokenRecorded(p) && p.tvl_usd < snapshot.floor_usd && !visibleProduct(p) &&
      !relatedRecordedBrand(p.slug, recordedSlugs)),
  );
  const ranked = candidates.map(p => valueCandidate(p, watchlist.has(p.slug), snapshot, peers))
    .sort((a, b) => b.implied_value_usd - a.implied_value_usd || byText(a.slug, b.slug));
  const board: BoardRow[] = ranked.map((row, i) => {
    row.rank = i + 1;
    return {
      slug: row.slug, name: row.name, rank: row.rank,
      implied_value_usd: row.implied_value_usd, farm_steps: row.farm_steps,
    };
  });
  const live = recorded.map(recordedRow).sort((a, b) => (b.mcap_usd ?? 0) - (a.mcap_usd ?? 0) || byText(a.slug, b.slug));
  return {
    board,
    radar: {
      as_of: snapshot.as_of, source: snapshot.source, floor_usd: snapshot.floor_usd, total_size: snapshot.protocols.length,
      watchlist_size: watchlist.size, early_size: ranked.length, live_size: live.length,
      excluded_size: snapshot.protocols.length - ranked.length - live.length, methodology: METHODOLOGY,
      rows: [...ranked, ...live],
    },
  };
}

export function boardIssue(board: BoardRow[], snapshot: Snapshot): string | null {
  if (board.length < 100 || board.length > 4000) return 'Board must contain 100–4000 rows.';
  const bySlug = new Map(snapshot.protocols.map(p => [p.slug, p]));
  const seen = new Set<string>();
  for (let i = 0; i < board.length; i++) {
    const row = board[i];
    if (bySlug.get(row.slug)?.name !== row.name || seen.has(row.slug)) return 'Bad or duplicate protocol: ' + row.slug;
    if (row.rank !== i + 1) return 'Ranks must be contiguous from one.';
    if (!whole(row.implied_value_usd) || row.implied_value_usd <= 0 || row.implied_value_usd > MAX_VALUE ||
        (i > 0 && board[i - 1].implied_value_usd < row.implied_value_usd)) return 'Invalid or unsorted value: ' + row.slug;
    if (row.farm_steps.length < 3 || row.farm_steps.length > 12 ||
        row.farm_steps.some(step => step.trim().length < 20 || step.trim().length > 600)) return 'Invalid plan: ' + row.slug;
    seen.add(row.slug);
  }
  const omitted = snapshot.watchlist.filter(slug => !seen.has(slug));
  if (omitted.length) return 'Missing official watchlist slugs: ' + omitted.join(', ');
  return board[0].implied_value_usd === board[board.length - 1].implied_value_usd ? 'Values must vary.' : null;
}

export function dataScript(radar: ReturnType<typeof buildRadar>['radar']) {
  const json = JSON.stringify(radar).replace(/</g, '\\u003c').replace(/\u2028/g, '\\u2028').replace(/\u2029/g, '\\u2029');
  return 'window.RADAR_DATA = ' + json + ';\n';
}
