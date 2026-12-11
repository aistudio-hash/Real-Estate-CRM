/**
 * Sprint 2 visual QA. Requires `npm run build` first; serves dist with `vite preview`.
 *  1. Screenshots: Home + Leads at 7 widths × light/dark; Design system at 1440 + 390.
 *  2. Layout: no horizontal page overflow at any width.
 *  3. Shell: hamburger behaviour per viewport (desktop rail toggle, tablet/mobile drawer, Escape closes).
 *  4. Accessibility: axe-core (WCAG 2.0/2.1/2.2 A+AA tags) on each route, light + dark.
 * Writes PNGs + report.json to docs/design/design-preview/sprint-2/. Exits non-zero on failures.
 */
import { spawn } from 'node:child_process';
import { mkdirSync, writeFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { createRequire } from 'node:module';
import { AxeBuilder } from '@axe-core/playwright';
// Playwright is pre-installed globally in CI images; resolve it through require so NODE_PATH works.
const { chromium } = createRequire(import.meta.url)('playwright');

const OUT = resolve(import.meta.dirname, '../../../docs/design/design-preview/sprint-2');
const PORT = 4173, BASE = `http://127.0.0.1:${PORT}`;
const WIDTHS = [1920, 1440, 1280, 1024, 768, 390, 360];
const HEIGHT = { 1920: 1080, 1440: 900, 1280: 800, 1024: 768, 768: 1024, 390: 844, 360: 780 };
mkdirSync(OUT, { recursive: true });

const viteBin = resolve(createRequire(import.meta.url).resolve('vite'), '../../../bin/vite.js');
const server = spawn(process.execPath, [viteBin, 'preview', '--bypass-lock', '--port', String(PORT), '--strictPort', '--host', '127.0.0.1'], { cwd: resolve(import.meta.dirname, '..'), stdio: 'pipe' });
await new Promise((r, j) => { server.stdout.on('data', (d) => String(d).includes(String(PORT)) && r()); setTimeout(() => j(new Error('preview did not start')), 15000); });

const browser = await chromium.launch();
const report = { screenshots: [], overflow: [], shell: [], axe: [], consoleErrors: [] };
const fail = [];

async function open(width, theme, path) {
  const ctx = await browser.newContext({ viewport: { width, height: HEIGHT[width] }, deviceScaleFactor: 1, reducedMotion: 'reduce' });
  await ctx.addInitScript((t) => { localStorage.setItem('fms-theme', t); if (!sessionStorage.getItem('qa-init')) { localStorage.removeItem('fms-ui'); sessionStorage.setItem('qa-init', '1'); } }, theme);
  const page = await ctx.newPage();
  page.on('console', (m) => m.type() === 'error' && report.consoleErrors.push(`${path}@${width}: ${m.text()}`));
  page.on('pageerror', (e) => report.consoleErrors.push(`${path}@${width}: ${e.message}`));
  await page.goto(BASE + path, { waitUntil: 'networkidle' });
  await page.waitForTimeout(350); // mock repository latency
  return { ctx, page };
}

// 1 + 2. Screenshots and overflow
for (const [route, name, widths] of [['/', 'home', WIDTHS], ['/leads', 'leads', WIDTHS], ['/design-system', 'design-system', [1440, 390]]]) {
  for (const width of widths) for (const theme of ['light', 'dark']) {
    const { ctx, page } = await open(width, theme, route);
    const file = `${name}-${width}-${theme}.png`;
    await page.screenshot({ path: resolve(OUT, file), fullPage: name !== 'design-system' || width === 390 ? true : false });
    report.screenshots.push(file);
    const o = await page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth);
    if (o > 0) { report.overflow.push({ route, width, theme, px: o }); fail.push(`overflow ${route}@${width} ${o}px`); }
    await ctx.close();
  }
}

// 3. Shell behaviour
async function shell(width, expect) {
  const { ctx, page } = await open(width, 'light', '/');
  const r = { width, ok: true, notes: [] };
  const mode = () => page.locator('[data-testid=sidebar]').getAttribute('data-mode').catch(() => null);
  const drawerVisible = () => page.locator('[data-testid=nav-drawer]').isVisible().catch(() => false);
  const sidebarCount = await page.locator('[data-testid=sidebar]').count();
  if (expect === 'desktop') {
    const before = await mode(); await page.click('[data-testid=hamburger]'); const after = await mode();
    await page.click('[data-testid=hamburger]'); const back = await mode();
    r.notes.push(`sidebar ${before} → ${after} → ${back}`);
    r.ok = before === 'full' && after === 'rail' && back === 'full';
    await page.click('[data-testid=hamburger]'); await page.reload({ waitUntil: 'networkidle' });
    const persisted = await mode(); r.notes.push(`after reload: ${persisted}`); r.ok &&= persisted === 'rail';
    await page.screenshot({ path: resolve(OUT, `shell-${width}-rail.png`) });
  } else {
    if (expect === 'tablet') { const m = await mode(); r.notes.push(`in-flow sidebar: ${m}`); r.ok &&= m === 'rail'; }
    else { r.notes.push(`in-flow sidebar count: ${sidebarCount}`); r.ok &&= sidebarCount === 0 && (await page.locator('[data-testid=tabbar]').isVisible()); }
    await page.click('[data-testid=hamburger]'); await page.waitForTimeout(100);
    const open1 = await drawerVisible(); r.notes.push(`drawer open: ${open1}`);
    await page.screenshot({ path: resolve(OUT, `shell-${width}-drawer.png`) });
    const focusInDrawer = await page.evaluate(() => !!document.activeElement?.closest('[role=dialog]'));
    r.notes.push(`focus inside drawer: ${focusInDrawer}`);
    await page.keyboard.press('Escape'); await page.waitForTimeout(100);
    const closed = !(await drawerVisible()); r.notes.push(`Escape closes: ${closed}`);
    await page.click('[data-testid=hamburger]'); await page.getByRole('dialog').getByRole('link', { name: /Leads/ }).click(); await page.waitForTimeout(150);
    const navClosed = !(await drawerVisible()) && page.url().endsWith('/leads'); r.notes.push(`navigating closes drawer: ${navClosed}`);
    r.ok &&= open1 && focusInDrawer && closed && navClosed;
  }
  if (!r.ok) fail.push(`shell @${width}: ${r.notes.join('; ')}`);
  report.shell.push(r); await ctx.close();
}
await shell(1440, 'desktop'); await shell(1024, 'tablet'); await shell(768, 'tablet'); await shell(390, 'mobile'); await shell(360, 'mobile');

// 4. Axe
for (const route of ['/', '/leads', '/design-system']) for (const theme of ['light', 'dark']) for (const width of [1440, 390]) {
  const { ctx, page } = await open(width, theme, route);
  const res = await new AxeBuilder({ page }).withTags(['wcag2a', 'wcag2aa', 'wcag21a', 'wcag21aa', 'wcag22aa']).analyze();
  const v = res.violations.map((x) => ({ id: x.id, impact: x.impact, nodes: x.nodes.length, sample: x.nodes.slice(0, 3).map((n) => n.target.join(' ')) }));
  report.axe.push({ route, theme, width, violations: v });
  if (v.length) fail.push(`axe ${route} ${theme} @${width}: ${v.map((x) => `${x.id}(${x.nodes})`).join(', ')}`);
  await ctx.close();
}

if (report.consoleErrors.length) fail.push(`${report.consoleErrors.length} console errors`);
report.failures = fail;
writeFileSync(resolve(OUT, 'report.json'), JSON.stringify(report, null, 2));
await browser.close(); server.kill();
console.log(`screenshots: ${report.screenshots.length}  overflow issues: ${report.overflow.length}  shell checks: ${report.shell.filter((s) => s.ok).length}/${report.shell.length}  axe runs: ${report.axe.length}`);
for (const s of report.shell) console.log(`  shell @${s.width}: ${s.ok ? 'PASS' : 'FAIL'} — ${s.notes.join('; ')}`);
if (fail.length) { console.log('FAILURES:\n  ' + fail.join('\n  ')); console.log(report.consoleErrors.slice(0, 5).join('\n')); process.exit(1); }
console.log('ALL CHECKS PASSED');
