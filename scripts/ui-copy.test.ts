import assert from 'node:assert/strict';
import { readdirSync, readFileSync } from 'node:fs';
import { test } from 'node:test';
import ts from 'typescript';

const root = new URL('../', import.meta.url);
const files = (readdirSync(new URL('src/', root), { recursive: true }) as string[]).map(file => `src/${file}`);
const read = (file: string) => readFileSync(new URL(file, root), 'utf8');

test('nothing players read has an em dash', () => {
  const found: string[] = [];
  for (const file of files.filter(name => name.endsWith('.ts'))) {
    const source = ts.createSourceFile(file, read(file), ts.ScriptTarget.Latest);
    const visit = (node: ts.Node) => {
      if ((ts.isStringLiteralLike(node) || ts.isTemplateHead(node) || ts.isTemplateMiddleOrTemplateTail(node)) && node.text.includes('—')) {
        found.push(`${file}:${source.getLineAndCharacterOfPosition(node.getStart(source)).line + 1}`);
      }
      ts.forEachChild(node, visit);
    };
    visit(source);
  }
  if (read('index.html').replace(/<!--[\s\S]*?-->/g, '').includes('—')) found.push('index.html');
  assert.deepEqual(found, []);
});

test('the UI keeps to its 2000s fonts', () => {
  const banned = /\b(monospace|Inter|Geist|Instrument Serif|Plus Jakarta Sans|Space Grotesk)\b/;
  const styled = files.filter(name => name.endsWith('.css')).concat('index.html');
  assert.deepEqual(styled.filter(file => read(file).split('\n').some(line => /font/.test(line) && banned.test(line))), []);
});
