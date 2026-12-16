import { createHash } from 'node:crypto';
import { readFile } from 'node:fs/promises';
import { join } from 'node:path';
import { writeAtomic } from './files';
import {
  AUDIT_DIR,
  AUDIT_DISTRICTS,
  type AuditDistrict,
  type AuditManifest,
  type AuditManifestEntry,
  loadEnvLocal,
  MANIFEST_PATH,
  matchesAuditFilter,
  currentPair,
  parseAuditFlags,
} from './audit-shared';

export type TriageGrade = 'A' | 'B' | 'C';
export type FixTarget = 'none' | 'building-atlas' | 'buildings-ts' | 'landmark-ts';

export interface TriageResult {
  pairHash?: string;
  id: string;
  name: string;
  district: AuditDistrict;
  type: 'landmark' | 'generic';
  archetypeOrModule: string;
  grade: TriageGrade;
  fix_target: FixTarget;
  summary: string;
  missing_features: string[];
  atlas_or_color_notes: string;
  silhouette_notes: string;
}

export interface AuditReport {
  generatedAt: string;
  model: string;
  counts: Record<TriageGrade, number>;
  results: TriageResult[];
}

const REPORT_JSON_PATH = join(AUDIT_DIR, 'REPORT.json');
const REPORT_MD_PATH = join(AUDIT_DIR, 'REPORT.md');

const GRADE_RANK: Record<TriageGrade, number> = { C: 0, B: 1, A: 2 };

function buildSystemPrompt(): string {
  return [
    'You are an architectural art-direction auditor for UMass Simulator, a stylized low-poly 3D campus game inspired by Apple 3D Maps.',
    'Compare Left (UMass Simulator stylized low-poly 3D game) vs Right (real Google Street View).',
    'We do NOT want photorealism — preserve the crisp low-poly Apple 3D Maps aesthetic.',
    'Identify concrete geometric, proportion, roof-shape, window-grid, facade-color, and ground-floor entrance differences.',
    'Respond ONLY with a single strict JSON object matching this exact schema:',
    '{',
    '  "id": string,',
    '  "grade": "A" | "B" | "C",',
    '  "fix_target": "none" | "building-atlas" | "buildings-ts" | "landmark-ts",',
    '  "summary": string,',
    '  "missing_features": string[],',
    '  "atlas_or_color_notes": string,',
    '  "silhouette_notes": string',
    '}',
    'Grading scale:',
    '- "A": Recognizable silhouette, accurate proportions/roof/facade color/window rhythm for low-poly Apple Maps style.',
    '- "B": Recognizable overall massing, but noticeable material/color mismatch, wrong roof pitch/style, or missing key facade articulation/entrance.',
    '- "C": Major silhouette, proportion, roof, color, or structural mismatch, or building looks like an unstyled stand-in.',
    'fix_target rules:',
    '- "none": Grade A (or minor nitpick not worth changing).',
    '- "building-atlas": Generic building texture/window-grid/facade-color/roof-tile fix in src/world/building-atlas.ts.',
    '- "buildings-ts": Generic building geometry/roof-pitch/spandrel/archetype rule fix in src/world/buildings.ts (or scripts/buildings.ts override).',
    '- "landmark-ts": Custom hero landmark geometry/color/entrance upgrade in src/world/landmarks/*.ts.',
  ].join('\n');
}

function normalizeResult(raw: Record<string, unknown>, entry: AuditManifestEntry): TriageResult {
  const grade = raw.grade === 'A' || raw.grade === 'B' || raw.grade === 'C' ? raw.grade : 'B';
  const validTargets: FixTarget[] = ['none', 'building-atlas', 'buildings-ts', 'landmark-ts'];
  const fix_target = validTargets.includes(raw.fix_target as FixTarget)
    ? (raw.fix_target as FixTarget)
    : entry.type === 'landmark'
      ? 'landmark-ts'
      : 'buildings-ts';
  const missing_features = Array.isArray(raw.missing_features)
    ? raw.missing_features.map(x => String(x)).filter(Boolean)
    : [];

  return {
    id: entry.id,
    name: entry.name,
    district: entry.district,
    type: entry.type,
    archetypeOrModule: entry.archetypeOrModule,
    grade,
    fix_target,
    summary: String(raw.summary ?? ''),
    missing_features,
    atlas_or_color_notes: String(raw.atlas_or_color_notes ?? ''),
    silhouette_notes: String(raw.silhouette_notes ?? ''),
  };
}

async function triagePair(
  entry: AuditManifestEntry,
  pairPath: string,
  apiKey: string,
  model: string,
): Promise<TriageResult> {
  const bytes = await readFile(pairPath);
  const b64 = bytes.toString('base64');

  const userPrompt = [
    `Building ID: ${entry.id}`,
    `Name: ${entry.name}`,
    `District: ${entry.district}`,
    `Type: ${entry.type}`,
    `Archetype or Landmark Module: ${entry.archetypeOrModule}`,
    `Height: ${entry.heightM}m`,
    ...(entry.triangles !== undefined ? [`Triangles: ${entry.triangles}`] : []),
    'Inspect the Left (UMass Simulator) vs Right (Google Street View) comparison card and return the strict JSON audit.',
  ].join('\n');

  const response = await fetch('https://api.openai.com/v1/chat/completions', {
    method: 'POST',
    signal: AbortSignal.timeout(60000),
    headers: {
      'Content-Type': 'application/json',
      Authorization: `Bearer ${apiKey}`,
    },
    body: JSON.stringify({
      model,
      response_format: { type: 'json_object' },
      messages: [
        { role: 'system', content: buildSystemPrompt() },
        {
          role: 'user',
          content: [
            { type: 'text', text: userPrompt },
            {
              type: 'image_url',
              image_url: { url: `data:image/jpeg;base64,${b64}`, detail: 'high' },
            },
          ],
        },
      ],
    }),
  });

  if (!response.ok) {
    const errText = await response.text().catch(() => '');
    throw new Error(`OpenAI API HTTP ${response.status} for ${entry.id}: ${errText.slice(0, 300)}`);
  }

  const payload = (await response.json()) as {
    choices?: { message?: { content?: string } }[];
  };
  const content = payload.choices?.[0]?.message?.content;
  if (!content) throw new Error(`Empty response from OpenAI Vision for ${entry.id}`);

  const parsed = JSON.parse(content) as Record<string, unknown>;
  return { ...normalizeResult(parsed, entry), pairHash: createHash('sha256').update(bytes).digest('hex') };
}

function renderMarkdownReport(report: AuditReport): string {
  const lines: string[] = [
    '# UMass Simulator Full-Campus Building Audit Report',
    '',
    `- **Generated:** ${report.generatedAt}`,
    `- **Model:** \`${report.model}\``,
    `- **Total Graded Pairs:** ${report.results.length} (A: ${report.counts.A}, B: ${report.counts.B}, C: ${report.counts.C})`,
    '',
    '---',
    '',
    '## 1. Generic Atlas & Rule Fixes (`building-atlas.ts` / `buildings.ts`) — Highest ROI Batch',
    '',
  ];

  const genericFixes = report.results
    .filter(
      r =>
        r.fix_target === 'building-atlas' ||
        r.fix_target === 'buildings-ts' ||
        (r.type === 'generic' && r.fix_target !== 'landmark-ts'),
    )
    .sort((a, b) => GRADE_RANK[a.grade] - GRADE_RANK[b.grade] || a.district.localeCompare(b.district));

  if (!genericFixes.length) {
    lines.push('_No generic building fixes recorded._', '');
  } else {
    lines.push('| Grade | ID | District | Archetype | Fix Target | Summary |');
    lines.push('| :---: | :--- | :--- | :--- | :--- | :--- |');
    for (const r of genericFixes) {
      lines.push(
        `| **${r.grade}** | \`${r.id}\` | ${r.district} | \`${r.archetypeOrModule}\` | \`${r.fix_target}\` | ${r.summary.replaceAll('|', '\\|')} |`,
      );
    }
    lines.push('');
    for (const r of genericFixes.filter(x => x.grade !== 'A')) {
      lines.push(`### [${r.grade}] ${r.name} (\`${r.id}\` — ${r.archetypeOrModule})`);
      lines.push(`- **Fix target:** \`${r.fix_target}\``);
      lines.push(`- **Summary:** ${r.summary}`);
      if (r.silhouette_notes) lines.push(`- **Silhouette / Roof:** ${r.silhouette_notes}`);
      if (r.atlas_or_color_notes) lines.push(`- **Atlas / Color:** ${r.atlas_or_color_notes}`);
      if (r.missing_features.length) {
        lines.push(`- **Missing features:** ${r.missing_features.join('; ')}`);
      }
      lines.push('');
    }
  }

  lines.push('---', '', '## 2. District Hero Upgrades (`landmarks/*.ts`) — Ranked C → B → A', '');

  const landmarkResults = report.results
    .filter(r => r.fix_target === 'landmark-ts' || r.type === 'landmark')
    .sort(
      (a, b) =>
        GRADE_RANK[a.grade] - GRADE_RANK[b.grade] ||
        a.district.localeCompare(b.district) ||
        a.id.localeCompare(b.id),
    );

  if (!landmarkResults.length) {
    lines.push('_No landmark audit results recorded._', '');
  } else {
    for (const district of AUDIT_DISTRICTS) {
      const items = landmarkResults.filter(r => r.district === district);
      if (!items.length) continue;
      lines.push(`### District: \`${district}\` (${items.length} graded)`);
      lines.push('');
      for (const r of items) {
        lines.push(`#### [${r.grade}] ${r.name} (\`${r.id}\` → \`${r.archetypeOrModule}.ts\`)`);
        lines.push(`- **Fix target:** \`${r.fix_target}\``);
        lines.push(`- **Summary:** ${r.summary}`);
        if (r.silhouette_notes) lines.push(`- **Silhouette / Proportions:** ${r.silhouette_notes}`);
        if (r.atlas_or_color_notes) lines.push(`- **Colors / Windows:** ${r.atlas_or_color_notes}`);
        if (r.missing_features.length) {
          lines.push(`- **Missing features:** ${r.missing_features.join('; ')}`);
        }
        lines.push('');
      }
    }
  }

  return lines.join('\n');
}

async function main() {
  await loadEnvLocal();
  const apiKey = process.env.OPENAI_API_KEY?.trim();
  if (!apiKey) {
    console.log(
      'Skipping audit:triage — OPENAI_API_KEY is not set in .env.local (this step is optional).',
    );
    return;
  }

  const flags = parseAuditFlags();
  const model = process.env.OPENAI_VISION_MODEL?.trim() || 'gpt-4.1';

  let manifest: AuditManifest;
  try {
    manifest = JSON.parse(await readFile(MANIFEST_PATH, 'utf8')) as AuditManifest;
  } catch {
    throw new Error('Missing audit/manifest.json. Run `npm run audit:fetch` and `npm run audit:snap` first.');
  }

  const candidates: { entry: AuditManifestEntry; pairPath: string }[] = [];
  for (const entry of manifest.entries) {
    if (!matchesAuditFilter(entry, flags)) continue;
    const pairPath = await currentPair(entry);
    if (pairPath) {
      candidates.push({ entry, pairPath });
    }
  }

  if (!candidates.length) {
    throw new Error('No stitched pair cards found in audit/pairs/ matching the filters. Run `npm run audit:snap` first.');
  }

  console.log(`Triaging ${candidates.length} pairs with OpenAI Vision (${model})...`);

  const newResults = new Map<string, TriageResult>();
  const concurrency = 4;
  let cursor = 0;

  async function worker() {
    while (cursor < candidates.length) {
      const idx = cursor++;
      const { entry, pairPath } = candidates[idx]!;
      const res = await triagePair(entry, pairPath, apiKey!, model);
      newResults.set(entry.id, res);
      console.log(
        `[${idx + 1}/${candidates.length}] ${entry.id} -> Grade ${res.grade} (${res.fix_target}): ${res.summary}`,
      );
    }
  }

  await Promise.all(Array.from({ length: Math.min(concurrency, candidates.length) }, () => worker()));

  // Merge with prior REPORT.json when filtering by district/only
  const merged = new Map<string, TriageResult>();
  if (flags.only || flags.districts) {
    const validHashes = new Map<string, string>();
    for (const entry of manifest.entries) {
      if (matchesAuditFilter(entry, flags)) continue;
      const pair = await currentPair(entry);
      if (pair) validHashes.set(entry.id, createHash('sha256').update(await readFile(pair)).digest('hex'));
    }
    try {
      const prev = JSON.parse(await readFile(REPORT_JSON_PATH, 'utf8')) as AuditReport;
      for (const r of prev.results ?? []) if (r.pairHash && validHashes.get(r.id) === r.pairHash) merged.set(r.id, r);
    } catch {
      // No prior report
    }
  }
  for (const [id, res] of newResults) merged.set(id, res);

  const sortedResults = [...merged.values()].sort(
    (a, b) =>
      GRADE_RANK[a.grade] - GRADE_RANK[b.grade] ||
      a.district.localeCompare(b.district) ||
      a.id.localeCompare(b.id),
  );

  const counts: Record<TriageGrade, number> = { A: 0, B: 0, C: 0 };
  for (const r of sortedResults) counts[r.grade]++;

  const report: AuditReport = {
    generatedAt: new Date().toISOString(),
    model,
    counts,
    results: sortedResults,
  };

  await Promise.all([
    writeAtomic(REPORT_JSON_PATH, JSON.stringify(report, null, 2)),
    writeAtomic(REPORT_MD_PATH, renderMarkdownReport(report)),
  ]);

  console.log(
    `\nAudit triage complete: ${sortedResults.length} pairs (A: ${counts.A}, B: ${counts.B}, C: ${counts.C}).`,
  );
  console.log('Wrote audit/REPORT.json and audit/REPORT.md.');
}

main().catch(err => {
  console.error(err);
  process.exit(1);
});
