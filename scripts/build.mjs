import fs from 'node:fs';
import path from 'node:path';
import { execFileSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const rootDir = path.resolve(__dirname, '..');
const distDir = path.join(rootDir, 'dist');

function collectFiles(dir, extFilter, out = []) {
  for (const entry of fs.readdirSync(dir, { withFileTypes: true })) {
    const full = path.join(dir, entry.name);
    if (entry.isDirectory()) {
      collectFiles(full, extFilter, out);
    } else if (!extFilter || entry.name.endsWith(extFilter)) {
      out.push(full);
    }
  }
  return out;
}

// 1. Validate syntax of every JS module before copying
const srcDir = path.join(rootDir, 'src');
const jsFiles = collectFiles(srcDir, '.js');
for (const file of jsFiles) {
  execFileSync(process.execPath, ['--check', file], { stdio: 'inherit' });
}

// 2. Clean and create dist/
fs.rmSync(distDir, { recursive: true, force: true });
fs.mkdirSync(distDir, { recursive: true });

// 3. Copy static application files preserving relative paths
fs.copyFileSync(path.join(rootDir, 'index.html'), path.join(distDir, 'index.html'));
fs.cpSync(path.join(rootDir, 'styles'), path.join(distDir, 'styles'), { recursive: true });
fs.cpSync(srcDir, path.join(distDir, 'src'), { recursive: true });

// 4. Add .nojekyll for GitHub Pages compatibility
fs.writeFileSync(path.join(distDir, '.nojekyll'), '');

// 5. Verify no absolute root-relative asset paths exist in dist/index.html
const indexHtml = fs.readFileSync(path.join(distDir, 'index.html'), 'utf8');
if (/(?:src|href)=["']\/[^/]/.test(indexHtml)) {
  throw new Error('Found non-relative asset path in dist/index.html');
}

const builtFiles = collectFiles(distDir);
let totalBytes = 0;
for (const file of builtFiles) {
  totalBytes += fs.statSync(file).size;
}

console.log(
  `Build complete: ${builtFiles.length} files written to dist/ (${(totalBytes / 1024).toFixed(1)} KB)`
);
