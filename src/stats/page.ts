import './page.css';
import { createHeatmap } from './heatmap';
import type { ZoneVisits } from './visit-map';
import { resolveStatsBaseUrl } from './config';

interface DayRow {
  day: string;
  people: number;
  newPeople: number;
  visits: number;
  hours: number;
  peakOnline: number;
}

const periods = { today: 'Today', week: '7 days', month: '30 days', all: 'All time' };
type Period = keyof typeof periods;
type Counts = Record<string, number>;

interface Totals {
  uniquePeople: number;
  totalVisits: number;
  activeSec: number;
  characters: Counts;
  actions: Counts;
  distance: Counts;
  hours: number[];
}

interface StatsSnapshot extends Totals {
  timeZone: string;
  since: string;
  today: string;
  detailDay: string;
  detailSince: string;
  onlineNow: number;
  zoneVisits?: ZoneVisits;
  ranges?: Record<Exclude<Period, 'all'>, Totals & { start: string; zones: ZoneVisits }>;
  text: string;
  totalHours: number;
  perDay: DayRow[];
}

const number = (value: number) => value.toLocaleString('en-US');
function duration(seconds: number) {
  const minutes = Math.floor(seconds / 60);
  if (!minutes) return seconds > 0 ? '<1 min' : '0 min';
  return minutes >= 60 ? number(Math.floor(minutes / 60)) + 'h ' + minutes % 60 + 'm' : minutes + ' min';
}

function scoreboard(s: Totals, online: number, lowerBound: boolean) {
  const board = document.createElement('dl');
  board.className = 'stats-board';
  for (const [label, value] of [
    ['Online now', number(online)], ['Total visits', number(s.totalVisits)],
    ['Unique players', number(s.uniquePeople) + (lowerBound ? '+' : '')], ['Playtime', duration(s.activeSec)],
  ] as const) {
    const cell = document.createElement('div');
    const key = document.createElement('dt');
    const count = document.createElement('dd');
    key.textContent = label;
    count.textContent = value;
    cell.append(key, count);
    board.append(cell);
  }
  return board;
}

function activity(hours: number[]) {
  const chart = document.createElement('section');
  chart.className = 'stats-section stats-activity';
  chart.innerHTML = '<header><h2>Visits by start hour</h2><output></output></header><div class="stats-bars"></div>';
  const output = chart.querySelector('output')!;
  const bars = chart.querySelector('.stats-bars')!;
  const peak = Math.max(...hours);
  hours.forEach((count, hour) => {
    const button = document.createElement('button');
    const label = (hour % 12 || 12) + (hour < 12 ? ' AM' : ' PM');
    const text = label + ' · ' + number(count) + (count === 1 ? ' visit' : ' visits');
    button.setAttribute('aria-label', text);
    button.style.setProperty('--pixels', String(count ? Math.max(1, Math.round(count / peak * 16)) : 0));
    button.dataset.tick = hour % 3 ? '' : label.replace(' ', '').toLowerCase();
    function select() {
      bars.querySelector('[aria-pressed=true]')?.setAttribute('aria-pressed', 'false');
      button.setAttribute('aria-pressed', 'true');
      output.textContent = text;
    }
    button.setAttribute('aria-pressed', 'false');
    button.onclick = button.onfocus = button.onmouseenter = select;
    bars.append(button);
    if (hour === hours.indexOf(peak)) select();
  });
  return chart;
}

function ranking(name: string, counts: Counts, labels: Record<string, string>, unit: string) {
  const panel = document.createElement('section');
  const title = document.createElement('h2');
  title.textContent = name;
  const subtitle = document.createElement('small');
  subtitle.textContent = unit;
  panel.append(title, subtitle);
  const rows = Object.entries(labels).map(([key, label]) => ({ label, count: counts[key] ?? 0 }))
    .filter(row => row.count > 0).sort((a, b) => b.count - a.count);
  if (!rows.length) {
    const empty = document.createElement('p');
    empty.textContent = 'No activity yet';
    panel.append(empty);
  }
  for (const { label, count } of rows) {
    const row = document.createElement('div');
    const value = document.createElement('b');
    value.textContent = unit === 'Distance' ? (count >= 1000 ? number(count / 1000) + ' km' : number(count) + ' m') : number(count);
    row.append(label, value);
    panel.append(row);
  }
  return panel;
}

function rankings(s: Totals) {
  const group = document.createElement('div');
  group.className = 'stats-section stats-ranks';
  group.append(
    ranking('Characters', s.characters, { sam: 'Sam', minuteman: 'Sam the Minuteman', makar: 'Cale Makar', cady: 'Cady Coleman' }, 'Picks'),
    ranking('Activities', s.actions, { hops: 'Jumps', postcards: 'Postcards', fastTravels: 'Fast travel', stadiumLights: 'Light toggles',
      busThanks: 'Bus driver thanks', beersGrabbed: 'Beers grabbed', beersDrunk: 'Beers drunk', blackouts: 'Blackouts' }, 'Actions'),
    ranking('Transportation', s.distance, { walkM: 'On foot', bikeM: 'Bike', skateM: 'Skates' }, 'Distance'),
  );
  return group;
}

function buildTable(headers: string[], rows: (string | number)[][]) {
  const wrap = document.createElement('div');
  wrap.className = 'stats-table-wrap';
  const table = document.createElement('table');
  table.className = 'stats-table';
  const thead = document.createElement('thead');
  const headRow = document.createElement('tr');
  for (const h of headers) {
    const th = document.createElement('th');
    th.textContent = h;
    headRow.append(th);
  }
  thead.append(headRow);
  const tbody = document.createElement('tbody');
  for (const row of rows) {
    const tr = document.createElement('tr');
    for (const cell of row) {
      const td = document.createElement('td');
      td.textContent = String(cell);
      tr.append(td);
    }
    tbody.append(tr);
  }
  table.append(thead, tbody);
  wrap.append(table);
  return wrap;
}

function extractBullets(text: string): string[] {
  return text
    .split('\n')
    .filter(line => line.startsWith('* '))
    .map(line => line.slice(2));
}

export function mountStatsPage(container: HTMLElement) {
  document.body.classList.add('stats-mode');
  document.title = 'UMass Simulator Stats';
  container.querySelector('#boot-status')?.remove();

  const baseUrl = resolveStatsBaseUrl();
  const jsonUrl = `${baseUrl ?? ''}/stats.json`;
  const rawUrl = baseUrl !== undefined ? `${baseUrl}/stats` : '/stats';

  const shell = document.createElement('div');
  shell.className = 'stats-shell';
  const card = document.createElement('div');
  card.className = 'stats-card';

  const head = document.createElement('header');
  head.className = 'stats-head';

  const titleBox = document.createElement('div');
  const h1 = document.createElement('h1');
  h1.textContent = 'UMass Simulator Stats';
  const meta = document.createElement('div');
  meta.className = 'stats-meta';
  meta.textContent = 'Loading stats...';
  titleBox.append(h1, meta);

  const actions = document.createElement('div');
  actions.className = 'stats-actions';
  const refreshBtn = document.createElement('button');
  refreshBtn.type = 'button';
  refreshBtn.className = 'stats-btn secondary';
  refreshBtn.textContent = '[ Refresh ]';

  const backLink = document.createElement('a');
  backLink.className = 'stats-btn';
  backLink.href = '/';
  backLink.textContent = '[ Back to Campus ]';

  actions.append(refreshBtn);
  if (baseUrl) {
    const rawLink = document.createElement('a');
    rawLink.className = 'stats-btn secondary';
    rawLink.href = rawUrl;
    rawLink.target = '_blank';
    rawLink.rel = 'noopener noreferrer';
    rawLink.textContent = '[ Raw Text ]';
    actions.append(rawLink);
  }
  actions.append(backLink);
  head.append(titleBox, actions);

  const body = document.createElement('div');
  card.append(head, body);
  shell.append(card);
  container.replaceChildren(shell);

  const heatmap = createHeatmap();
  let disposed = false;

  let period: Period = 'all';
  let snapshot: StatsSnapshot | undefined;
  const filters = document.createElement('div');
  filters.className = 'stats-filters';
  filters.setAttribute('role', 'group');
  filters.setAttribute('aria-label', 'Date range');
  for (const key of Object.keys(periods) as Period[]) {
    const button = document.createElement('button');
    button.className = 'stats-btn';
    button.textContent = periods[key];
    button.dataset.period = key;
    button.onclick = () => {
      period = key;
      if (snapshot) render(snapshot);
    };
    filters.append(button);
  }
  card.insertBefore(filters, body);
  filters.hidden = true;

  function render(snap: StatsSnapshot) {
    filters.hidden = !snap.ranges;
    for (const button of filters.querySelectorAll('button')) {
      button.setAttribute('aria-pressed', String(button.dataset.period === period));
    }
    const range = period === 'all' ? undefined : snap.ranges?.[period];
    const totals = range ?? snap;
    const days = snap.perDay.filter(d => !range || d.day >= range.start);
    const partial = range && snap.detailSince > snap.since && range.start <= snap.detailDay;
    const lowerBound = !!partial && days.filter(d => d.people).length > 1;
    const dates = range ? (range.start === snap.today ? snap.today : range.start + ' – ' + snap.today)
      : 'Since ' + new Date(snap.since).toLocaleDateString('en-US', { timeZone: snap.timeZone });
    meta.textContent = dates + ' · ' + snap.timeZone;
    const nodes: HTMLElement[] = [scoreboard({ ...totals, activeSec: totals.activeSec ?? snap.totalHours * 3600 }, snap.onlineNow, lowerBound)];
    if (partial) {
      const note = document.createElement('div');
      note.className = 'stats-meta';
      note.textContent = 'Map, hourly chart and rankings available since ' +
        new Date(snap.detailSince).toLocaleString('en-US', { timeZone: snap.timeZone }) + '.' +
        (lowerBound ? ' Unique players shown as a minimum.' : '');
      nodes.push(note);
    }
    if (totals.hours) nodes.push(activity(totals.hours));
    nodes.push(heatmap.root);
    if (totals.characters) nodes.push(rankings(totals));
    if (!range) {
      const list = document.createElement('ul');
      list.className = 'stats-list';
      for (const item of extractBullets(snap.text)) {
        const li = document.createElement('li');
        li.textContent = item;
        list.append(li);
      }
      nodes.push(list);
    }
    if (days.length) {
      const section = document.createElement('section');
      section.className = 'stats-section';
      section.innerHTML = '<h2>Per day</h2>';
      section.append(buildTable(
        ['day', 'people', 'new', 'visits', 'hours', 'peak online'],
        days.map(d => [d.day, d.people, d.newPeople, d.visits, d.hours.toFixed(1), d.peakOnline]),
      ));
      nodes.push(section);
    }
    body.replaceChildren(...nodes);
    void heatmap.update(range ? range.zones : snap.zoneVisits);
  }

  async function load() {
    if (disposed) return;
    refreshBtn.disabled = true;
    try {
      const res = await fetch(jsonUrl, { cache: 'no-store' });
      if (!res.ok) throw new Error(`HTTP ${res.status}`);
      const snap = (await res.json()) as StatsSnapshot;
      if (disposed) return;

      snapshot = snap;
      render(snap);
    } catch {
      if (disposed) return;
      meta.textContent = 'America/New_York';
      filters.hidden = true;
      const msg = document.createElement('div');
      msg.className = 'stats-status';
      msg.textContent = baseUrl
        ? `Could not reach the stats server at ${jsonUrl}. Start the server with "cd server && npm start" or check VITE_MP_URL / VITE_STATS_URL.`
        : 'Stats server is not configured (set VITE_MP_URL or VITE_STATS_URL).';
      body.replaceChildren(msg);
    } finally {
      if (!disposed) refreshBtn.disabled = false;
    }
  }

  refreshBtn.onclick = () => { void load(); };
  void load();

  return {
    dispose() {
      disposed = true;
      heatmap.dispose();
      document.body.classList.remove('stats-mode');
      shell.remove();
    },
  };
}
