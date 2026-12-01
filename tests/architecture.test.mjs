import assert from 'node:assert/strict';
import { readFileSync, readdirSync, statSync } from 'node:fs';
import { dirname, join, relative, resolve, sep } from 'node:path';
import { fileURLToPath } from 'node:url';
import test from 'node:test';
import ts from 'typescript';

const root = fileURLToPath(new URL('../', import.meta.url));
const projectPath = (path) => relative(root, path).split(sep).join('/');
const extensions = ['.ts', '.mjs', '.js', '.mts', '.cts', '.cjs', '.tsx', '.jsx'];
const framework = /^(?:astro(?:$|[:/])|@astrojs\/|playwright(?:$|[-/]))/;

// Inspect source imports, re-exports and literal dynamic imports. Walk project
// modules only: an indirect reverse dependency must fail with its import chain.
function checkImports(entries, rule) {
  const visited = new Set();
  function visit(file, parents) {
    if (visited.has(file)) return;
    visited.add(file);
    const chain = [...parents, file];
    const { importedFiles } = ts.preProcessFile(readFileSync(join(root, file), 'utf8'), true, true);
    for (const { fileName } of importedFiles) {
      let dependency = fileName;
      if (fileName.startsWith('.')) {
        const base = resolve(root, dirname(file), fileName);
        const candidates = [base, ...extensions.map((ext) => base + ext), ...extensions.map((ext) => join(base, 'index' + ext))];
        const target = candidates.find((path) => statSync(path, { throwIfNoEntry: false })?.isFile());
        assert.ok(target, `Unresolved import: ${file} -> ${fileName}`);
        dependency = projectPath(target);
      }
      assert.ok(rule(dependency, fileName), [...chain, dependency].join(' -> '));
      if (fileName.startsWith('.')) visit(dependency, chain);
    }
  }
  for (const entry of entries) visit(entry, []);
}

test('the Node domain can be used without Astro, tooling or a presentation adapter', () => {
  const directory = 'src/domain';
  const files = readdirSync(join(root, directory), { recursive: true })
    .filter((name) => extensions.some((ext) => name.endsWith(ext)))
    .map((name) => `${directory}/${name.split(sep).join('/')}`);
  checkImports(files, (dependency, specifier) => !framework.test(dependency)
    && (!specifier.startsWith('.') || dependency.startsWith(directory + '/')));
});

test('public URL construction has no dependency on collection data or framework modules', () => {
  checkImports(['src/lib/routes.ts'], (dependency) => !framework.test(dependency)
    && !dependency.startsWith('src/domain/') && dependency !== 'src/lib/catalog.ts');
});

test('built-file publication checks stay independent of live HTTP, browser and CLI orchestration', () => {
  const live = new Set(['scripts/verify-online.mjs', 'scripts/verification/http.mjs', 'scripts/verify-online-browser.mjs']);
  checkImports(['scripts/verify-i18n-publication.mjs'], (dependency) => !live.has(dependency)
    && !framework.test(dependency) && !/^(?:node:)?(?:child_process|https?|net)$/.test(dependency));
});
