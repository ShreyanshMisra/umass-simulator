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

interface HourRow {
  hour: string;
  people: number;
  peakOnline: number;
}

interface StatsSnapshot {
  title: string;
  timeZone: string;
  since: string;
  onlineNow: number;
  zoneVisits?: ZoneVisits;
  text: string;
  perDay: DayRow[];
  perHour: HourRow[];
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
  const onlineBadge = document.createElement('div');
  onlineBadge.className = 'stats-online';
  onlineBadge.hidden = true;
  titleBox.append(h1, meta, onlineBadge);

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

  async function load() {
    if (disposed) return;
    refreshBtn.disabled = true;
    try {
      const res = await fetch(jsonUrl, { cache: 'no-store' });
      if (!res.ok) throw new Error(`HTTP ${res.status}`);
      const snap = (await res.json()) as StatsSnapshot;
      if (disposed) return;

      meta.textContent = `${snap.timeZone}, since ${snap.since}`;
      onlineBadge.hidden = false;
      onlineBadge.textContent = `Online now: ${snap.onlineNow}`;

      const nodes: HTMLElement[] = [heatmap.root];
      const bullets = extractBullets(snap.text);
      if (bullets.length > 0) {
        const ul = document.createElement('ul');
        ul.className = 'stats-list';
        for (const item of bullets) {
          const li = document.createElement('li');
          li.textContent = item;
          ul.append(li);
        }
        nodes.push(ul);
      }

      if (snap.perDay.length > 0) {
        const sec = document.createElement('section');
        sec.className = 'stats-section';
        const h2 = document.createElement('h2');
        h2.textContent = 'Per day';
        sec.append(
          h2,
          buildTable(
            ['day', 'people', 'new', 'visits', 'hours', 'peak online'],
            snap.perDay.map(d => [d.day, d.people, d.newPeople, d.visits, d.hours.toFixed(1), d.peakOnline]),
          ),
        );
        nodes.push(sec);
      }

      if (snap.perHour.length > 0) {
        const sec = document.createElement('section');
        sec.className = 'stats-section';
        const h2 = document.createElement('h2');
        h2.textContent = 'Per hour';
        sec.append(
          h2,
          buildTable(
            ['hour', 'people', 'peak online'],
            snap.perHour.map(h => [h.hour, h.people, h.peakOnline]),
          ),
        );
        nodes.push(sec);
      }

      body.replaceChildren(...nodes);
      void heatmap.update(snap.zoneVisits);
    } catch {
      if (disposed) return;
      meta.textContent = 'America/New_York';
      onlineBadge.hidden = true;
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
