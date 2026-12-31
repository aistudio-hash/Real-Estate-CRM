/**
 * Visual + accessibility + flow QA on the production build (served by `next start`).
 *  1. Overflow: every route × 7 widths — the page must never scroll sideways.
 *  2. Screenshots: key routes × 7 widths × light/dark; secondary routes at 1440/768/390 (+390 dark).
 *  3. Shell: hamburger per viewport (desktop rail toggle + persistence, tablet/mobile drawer).
 *  4. Flows: real sign-in with MFA, role guards, project wizard end to end.
 *  5. axe-core (WCAG 2.0/2.1/2.2 A + AA) on every route at 1440 and 390, light + dark.
 * Output: docs/design/design-preview/sprint-3/ (PNGs + report.json). Exit code 1 on any failure.
 */
import { spawn } from 'node:child_process';
import { mkdirSync, rmSync, writeFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { createRequire } from 'node:module';
import { AxeBuilder } from '@axe-core/playwright';

const require = createRequire(import.meta.url);
const { chromium } = require('playwright'); // pre-installed globally; resolved via NODE_PATH
const SPRINT = process.env.QA_SPRINT ?? 'sprint-5';
const OUT = resolve(import.meta.dirname, `../../../docs/design/design-preview/${SPRINT}`);
const PORT = 4173, BASE = `http://127.0.0.1:${PORT}`;
const WIDTHS = [1920, 1440, 1280, 1024, 768, 390, 360];
const HEIGHT = { 1920: 1080, 1440: 900, 1280: 800, 1024: 768, 768: 1024, 390: 844, 360: 780 };
rmSync(OUT, { recursive: true, force: true }); mkdirSync(OUT, { recursive: true });

const PERSONAS = {
  none: null,
  super: { userId: 'u0', name: 'Platform Owner', email: 'owner@fms.demo', role: 'super_admin', businessId: null },
  admin: { userId: 'u1', name: 'Kavya Rao', email: 'kavya@sahyadri.demo', role: 'business_admin', businessId: 'b1' },
};
// [path, persona, file name, tier]  tier "key" = all widths × both themes
const ROUTES = [
  ['/login', 'none', 'login', 'key'],
  ['/login/verify', 'none', 'verify', 'minor'],
  ['/forgot-password', 'none', 'forgot', 'minor'],
  ['/reset-password?token=demo', 'none', 'reset', 'minor'],
  ['/admin', 'super', 'admin-overview', 'key'],
  ['/admin/businesses', 'super', 'admin-businesses', 'minor'],
  ['/admin/businesses/b2', 'super', 'admin-business-detail', 'minor'],
  ['/admin/businesses/b2?tab=billing', 'super', 'admin-business-billing', 'minor'],
  ['/admin/billing', 'super', 'admin-billing', 'key'],
  ['/admin/work', 'super', 'admin-work', 'key'],
  ['/admin/work?tab=updates', 'super', 'admin-work-updates', 'minor'],
  ['/admin/onboarding', 'super', 'admin-onboarding', 'minor'],
  ['/admin/requests', 'super', 'admin-requests', 'key'],
  ['/admin/features', 'super', 'admin-features', 'key'],
  ['/requests', 'admin', 'client-requests', 'key'],
  ['/login?client=konkan-realty-partners', 'none', 'login-client', 'minor'],
  ['/plan', 'admin', 'plan', 'key'],
  ['/website/sahyadri-developers', 'none', 'client-site', 'key'],
  ['/admin/team', 'super', 'admin-team', 'minor'],
  ['/admin/users', 'super', 'admin-users', 'minor'],
  ['/admin/integrations', 'super', 'admin-integrations', 'minor'],
  ['/admin/audit', 'super', 'admin-audit', 'minor'],
  ['/admin/settings', 'super', 'admin-settings', 'minor'],
  ['/', 'admin', 'home', 'key'],
  ['/leads', 'admin', 'leads', 'minor'],
  ['/leads/L1', 'admin', 'customer-360', 'key'],
  ['/pipeline', 'admin', 'pipeline', 'key'],
  ['/sources', 'admin', 'lead-sources', 'minor'],
  ['/inbox', 'admin', 'inbox', 'minor'],
  ['/inbox/th1', 'admin', 'inbox-thread', 'key'],
  ['/ai-calling', 'admin', 'ai-calling', 'key'],
  ['/ai-calling/calls/c1', 'admin', 'ai-call-live', 'key'],
  ['/ai-calling/calls/c4', 'admin', 'ai-call-done', 'minor'],
  ['/ai-calling/agent', 'admin', 'ai-agent', 'minor'],
  ['/automations', 'admin', 'automations', 'minor'],
  ['/automations/a1', 'admin', 'automation-studio', 'key'],
  ['/projects', 'admin', 'projects', 'key'],
  ['/projects/p1', 'admin', 'project-detail', 'minor'],
  ['/projects/new', 'admin', 'project-new', 'minor'],
];

const nextBin = resolve(require.resolve('next/package.json'), '../dist/bin/next');
const server = spawn(process.execPath, [nextBin, 'start', '-p', String(PORT), '-H', '127.0.0.1'], { cwd: resolve(import.meta.dirname, '..'), stdio: 'pipe' });
await new Promise((r, j) => { server.stdout.on('data', (d) => /Ready|started server/i.test(String(d)) && r()); setTimeout(() => j(new Error('next start did not start')), 30000); });

const browser = await chromium.launch();
const report = { screenshots: [], overflow: [], shell: [], flows: [], axe: [], consoleErrors: [] };
const fail = [];

async function open(width, theme, path, persona = 'none', { challenge } = {}) {
  const ctx = await browser.newContext({ viewport: { width, height: HEIGHT[width] }, deviceScaleFactor: 1, reducedMotion: 'reduce' });
  const s = PERSONAS[persona];
  await ctx.addInitScript(({ t, s, challenge }) => {
    localStorage.setItem('fms-theme', t);
    if (!sessionStorage.getItem('qa-init')) {
      localStorage.removeItem('fms-ui');
      const state = { session: s ? { ...s, issuedAt: '2026-12-11T09:00:00Z', simulated: true } : null, activeBusinessId: s?.businessId ?? null, challenge: challenge ?? null };
      sessionStorage.setItem('fms-session', JSON.stringify({ state, version: 0 }));
      sessionStorage.setItem('qa-init', '1');
    }
  }, { t: theme, s, challenge });
  const page = await ctx.newPage();
  page.on('console', (m) => m.type() === 'error' && report.consoleErrors.push(`${path}@${width}: ${m.text()}`));
  page.on('pageerror', (e) => report.consoleErrors.push(`${path}@${width}: ${e.message}`));
  await page.goto(BASE + path, { waitUntil: 'networkidle' });
  await page.waitForTimeout(350); // simulated repository latency
  return { ctx, page };
}
const verifyOpts = (path) => (path === '/login/verify' ? { challenge: { id: 'qa', maskedEmail: 'o•••@fms.demo' } } : {});

// 1 + 2. Overflow on every route/width; screenshots per tier
for (const [path, persona, name, tier] of ROUTES) {
  for (const width of WIDTHS) for (const theme of ['light', 'dark']) {
    const shoot = tier === 'key' || (theme === 'light' && [1440, 768, 390].includes(width)) || (theme === 'dark' && width === 390);
    if (!shoot && theme === 'dark') continue;
    const { ctx, page } = await open(width, theme, path, persona, verifyOpts(path));
    const o = await page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth);
    if (o > 0) { report.overflow.push({ path, width, theme, px: o }); fail.push(`overflow ${path}@${width} ${theme} ${o}px`); }
    if (shoot) { const f = `${name}-${width}-${theme}.png`; await page.screenshot({ path: resolve(OUT, f), fullPage: true }); report.screenshots.push(f); }
    await ctx.close();
  }
}

// 3. Shell behaviour (business admin)
async function shell(width, expect) {
  const { ctx, page } = await open(width, 'light', '/', 'admin');
  const r = { width, ok: true, notes: [] };
  const mode = () => page.locator('[data-testid=sidebar]').getAttribute('data-mode').catch(() => null);
  const drawerVisible = () => page.locator('[data-testid=nav-drawer]').isVisible().catch(() => false);
  if (expect === 'desktop') {
    const a = await mode(); await page.click('[data-testid=hamburger]'); const b = await mode(); await page.click('[data-testid=hamburger]'); const c = await mode();
    await page.click('[data-testid=hamburger]'); await page.reload({ waitUntil: 'networkidle' }); const d = await mode();
    r.notes.push(`sidebar ${a} → ${b} → ${c}; after reload ${d}`); r.ok = a === 'full' && b === 'rail' && c === 'full' && d === 'rail';
    await page.screenshot({ path: resolve(OUT, `shell-${width}-rail.png`) });
  } else {
    if (expect === 'tablet') { const m = await mode(); r.notes.push(`in-flow: ${m}`); r.ok &&= m === 'rail'; }
    else { const n = await page.locator('[data-testid=sidebar]').count(); r.notes.push(`in-flow sidebars: ${n}`); r.ok &&= n === 0 && (await page.locator('[data-testid=tabbar]').isVisible()); }
    await page.click('[data-testid=hamburger]'); await page.waitForTimeout(100);
    const opened = await drawerVisible(); const focus = await page.evaluate(() => !!document.activeElement?.closest('[role=dialog]'));
    await page.screenshot({ path: resolve(OUT, `shell-${width}-drawer.png`) });
    await page.keyboard.press('Escape'); await page.waitForTimeout(100); const esc = !(await drawerVisible());
    await page.click('[data-testid=hamburger]'); await page.getByRole('dialog').getByRole('link', { name: /Projects/ }).click(); await page.waitForTimeout(300);
    const nav = !(await drawerVisible()) && page.url().endsWith('/projects');
    r.notes.push(`drawer ${opened}, focus in ${focus}, Escape closes ${esc}, nav closes ${nav}`); r.ok &&= opened && focus && esc && nav;
  }
  if (!r.ok) fail.push(`shell @${width}: ${r.notes.join('; ')}`);
  report.shell.push(r); await ctx.close();
}
await shell(1440, 'desktop'); await shell(1024, 'tablet'); await shell(768, 'tablet'); await shell(390, 'mobile'); await shell(360, 'mobile');

// 4. Flows
async function flow(name, fn) {
  try { await fn(); report.flows.push({ name, ok: true }); }
  catch (e) { report.flows.push({ name, ok: false, error: String(e.message).split('\n')[0] }); fail.push(`flow "${name}": ${String(e.message).split('\n')[0]}`); }
}
const must = (cond, msg) => { if (!cond) throw new Error(msg); };
await flow('Super Admin signs in with MFA and lands on the platform overview', async () => {
  const { ctx, page } = await open(1440, 'light', '/login');
  await page.getByRole('button', { name: /Super Admin/ }).click();
  await page.getByRole('button', { name: 'Sign in', exact: true }).click();
  await page.getByLabel('Verification code').fill('246810');
  await page.getByRole('button', { name: 'Verify' }).click();
  await page.waitForURL('**/admin'); await page.getByRole('heading', { name: 'Platform overview' }).waitFor({ timeout: 8000 });
  await page.getByTestId('account-menu').click(); await page.getByRole('menuitem', { name: 'Sign out' }).click();
  await page.waitForURL('**/login'); await ctx.close();
});
await flow('Signed-out visitor is sent to login, then back to where they were going', async () => {
  const { ctx, page } = await open(1440, 'light', '/projects');
  must(new URL(page.url()).pathname === '/login', 'not redirected to login');
  await page.getByLabel('Work email').fill('siddharth@sahyadri.demo'); await page.getByLabel('Password', { exact: true }).fill('demo1234');
  await page.getByRole('button', { name: 'Sign in', exact: true }).click();
  await page.waitForURL('**/projects'); await ctx.close();
});
await flow('Business admin cannot open Super Admin pages', async () => {
  const { ctx, page } = await open(1440, 'light', '/admin/businesses', 'admin');
  must(new URL(page.url()).pathname === '/', `expected redirect to /, got ${page.url()}`); await ctx.close();
});
await flow('Super Admin enters a business workspace from the switcher', async () => {
  const { ctx, page } = await open(1440, 'light', '/admin', 'super');
  await page.getByTestId('workspace-switcher').click(); await page.getByRole('menuitem', { name: 'Sahyadri Developers' }).click();
  // The business workspace mounts just after the URL changes, so wait (up to 5 s) for its nav instead of sampling once.
  await page.waitForURL(`${BASE}/`);
  const shown = await page.getByRole('navigation', { name: 'Main' }).getByRole('link', { name: /Leads/ }).waitFor({ state: 'visible', timeout: 5000 }).then(() => true, () => false);
  must(shown, 'business nav not shown'); await ctx.close();
});
await flow('Project wizard validates each step and creates the project', async () => {
  const { ctx, page } = await open(390, 'light', '/projects/new', 'admin');
  await page.getByRole('button', { name: 'Continue' }).click();
  must(await page.getByText('Project name is too short').isVisible(), 'step 1 validation not shown');
  await page.getByLabel('Project name').fill('QA Heights'); await page.getByLabel('Possession').fill('Mar 2029'); await page.getByLabel('RERA registration').fill('Applied');
  await page.getByRole('button', { name: 'Continue' }).click();
  await page.getByLabel('Locality').fill('Sector 12, Ulwe'); await page.getByLabel('PIN code').fill('410206');
  await page.getByRole('button', { name: 'Continue' }).click();
  await page.getByRole('button', { name: 'Continue' }).click();
  must(await page.getByText('QA Heights').first().isVisible(), 'review step missing name');
  await page.screenshot({ path: resolve(OUT, 'flow-project-review-390.png'), fullPage: true });
  await page.getByRole('button', { name: 'Create project' }).click();
  await page.waitForURL(/\/projects\/p\d+$/); await page.getByRole('heading', { name: /QA Heights/ }).waitFor({ timeout: 8000 }); await ctx.close();
});
await flow('Suspending a business needs a reason and updates its status', async () => {
  const { ctx, page } = await open(1440, 'light', '/admin/businesses/b4', 'super');
  await page.getByRole('button', { name: 'Stop access' }).click();
  const confirm = page.getByRole('dialog').getByRole('button', { name: 'Stop access' });
  must(await confirm.isDisabled(), 'confirm should be disabled without a reason');
  await page.getByLabel('Reason').fill('QA test suspension'); await confirm.click();
  await page.getByRole('button', { name: 'Restore access' }).first().waitFor(); await ctx.close();
});

async function drag(page, from, to) {
  await page.getByTestId(from).scrollIntoViewIfNeeded(); // the grab point must be on screen, wherever the layout puts the card
  const a = await page.getByTestId(from).boundingBox(); const b = await page.getByTestId(to).boundingBox();
  await page.mouse.move(a.x + a.width / 2, a.y + a.height - 12); await page.mouse.down(); // grab by the next-step line: the name link and menu don't start drags
  await page.mouse.move(a.x + a.width / 2 + 10, a.y + a.height - 8, { steps: 3 });
  await page.mouse.move(b.x + b.width / 2, b.y + 80, { steps: 12 }); await page.waitForTimeout(100); await page.mouse.up();
}
await flow('Dragging a pipeline card to the next column moves the lead', async () => {
  const { ctx, page } = await open(1440, 'light', '/pipeline', 'admin');
  await page.getByTestId('card-L4').waitFor({ timeout: 8000 });
  await drag(page, 'card-L4', 'column-sales_conversation');
  await page.getByTestId('column-sales_conversation').getByTestId('card-L4').waitFor({ timeout: 4000 });
  await page.getByText('Moved to In discussion').waitFor();
  await page.screenshot({ path: resolve(OUT, 'flow-pipeline-drag-1440.png') }); await ctx.close();
});
await flow('A "Not a fit" lead dragged forward is moved back with a reason', async () => {
  const { ctx, page } = await open(1440, 'light', '/pipeline', 'admin');
  await page.getByTestId('card-L10').waitFor({ timeout: 8000 });
  await drag(page, 'card-L10', 'column-sales_conversation');
  await page.getByText(/Requalify before moving/).waitFor({ timeout: 4000 });
  await page.getByTestId('column-qualification').getByTestId('card-L10').waitFor({ timeout: 4000 }); await ctx.close();
});
await flow('On a phone, a lead is moved with its menu (no dragging)', async () => {
  const { ctx, page } = await open(390, 'light', '/pipeline', 'admin');
  await page.getByRole('radio', { name: /Qualifying/ }).click();
  await page.getByRole('button', { name: /Move Rohan Deshmukh/ }).click();
  await page.getByRole('menuitem', { name: 'In discussion' }).click();
  await page.getByText('Moved to In discussion').waitFor();
  await page.getByRole('radio', { name: /In discussion/ }).click();
  must(await page.getByRole('link', { name: 'Rohan Deshmukh' }).isVisible(), 'Rohan not in In discussion');
  await page.screenshot({ path: resolve(OUT, 'flow-pipeline-mobile-390.png'), fullPage: true }); await ctx.close();
});
await flow('Add lead validates, warns about a duplicate number, then creates the lead', async () => {
  const { ctx, page } = await open(390, 'light', '/leads', 'admin');
  await page.getByRole('button', { name: 'Add lead' }).click();
  const form = page.getByRole('form', { name: 'Add lead' });
  await form.getByRole('button', { name: 'Add lead' }).click();
  must(await page.getByText('Enter the customer’s name').isVisible(), 'name validation not shown');
  await page.getByLabel('Customer name').fill('Farhan Qureshi'); await page.getByLabel('Mobile number').fill('98765 02140');
  await page.getByLabel('Budget from (₹ L)').fill('120'); await page.getByLabel('Budget to (₹ L)').fill('90');
  await form.getByRole('button', { name: 'Add lead' }).click();
  must(await page.getByText('Maximum must be at least the minimum').isVisible(), 'budget refine not shown');
  await page.getByLabel('Budget to (₹ L)').fill('140');
  await form.getByRole('button', { name: 'Add lead' }).click();
  await page.getByTestId('duplicate-warning').waitFor({ timeout: 4000 });
  must(await form.getByText(/Rohan Deshmukh/).first().isVisible(), 'duplicate does not name the match');
  await page.screenshot({ path: resolve(OUT, 'flow-add-lead-duplicate-390.png') });
  await page.getByRole('button', { name: 'Add anyway' }).click();
  await page.waitForURL(/\/leads\/L\d+$/); await page.getByRole('heading', { name: /Farhan Qureshi/ }).waitFor({ timeout: 8000 }); await ctx.close();
});
await flow('A note added on Customer 360° appears at the top of the timeline', async () => {
  const { ctx, page } = await open(1440, 'light', '/leads/L1', 'admin');
  await page.getByRole('button', { name: 'Add note' }).click();
  must(await page.getByText('Write a note first').isVisible(), 'empty note not refused');
  await page.getByLabel('Add a note').fill('QA: prefers Tower A, 15th floor');
  await page.getByRole('button', { name: 'Add note' }).click();
  await page.getByTestId('timeline').locator('li').first().getByText('QA: prefers Tower A').waitFor({ timeout: 4000 }); await ctx.close();
});
await flow('Selecting leads shows the bulk bar and assigns them', async () => {
  const { ctx, page } = await open(1440, 'light', '/leads', 'admin');
  const boxes = page.getByRole('checkbox', { name: 'Select row' });
  await boxes.nth(0).click(); await boxes.nth(1).click();
  await page.getByTestId('bulk-bar').waitFor();
  await page.getByLabel('Assign to').selectOption({ label: 'Neha Gupta' });
  await page.screenshot({ path: resolve(OUT, 'flow-bulk-assign-1440.png') });
  await page.getByRole('button', { name: 'Assign', exact: true }).click();
  await page.getByText('2 leads assigned').waitFor();
  must(!(await page.getByTestId('bulk-bar').isVisible()), 'selection not cleared'); await ctx.close();
});
await flow('Connect-a-source dialog shows only a placeholder address', async () => {
  const { ctx, page } = await open(390, 'light', '/sources', 'admin');
  await page.getByRole('button', { name: 'Connect a source' }).click();
  must((await page.getByTestId('webhook-url').innerText()).includes('example.com'), 'webhook is not a placeholder');
  await page.screenshot({ path: resolve(OUT, 'flow-connect-source-390.png') }); await ctx.close();
});

await flow('Inbox: a suggested reply is sent and marked "Simulated · not sent"', async () => {
  const { ctx, page } = await open(1440, 'light', '/inbox/th1', 'admin');
  await page.getByRole('button', { name: /Suggested reply/ }).click();
  await page.getByRole('button', { name: 'Send reply (simulated)' }).click();
  await page.getByTestId('messages').getByText('Simulated · not sent').waitFor({ timeout: 4000 });
  await page.screenshot({ path: resolve(OUT, 'flow-inbox-reply-1440.png') }); await ctx.close();
});
await flow('Inbox: after the 24-hour window only approved templates can be sent', async () => {
  const { ctx, page } = await open(1440, 'light', '/inbox/th7', 'admin');
  must(await page.getByLabel('Message', { exact: true }).isDisabled(), 'free text should be locked');
  await page.getByRole('button', { name: 'Insert a template' }).click();
  must((await page.getByRole('menuitem', { name: /Price revision notice/ }).getAttribute('data-disabled')) !== null, 'unapproved template should be disabled');
  await page.getByRole('menuitem', { name: /Callback \(Hindi\)/ }).click();
  await page.getByRole('button', { name: 'Send reply (simulated)' }).click();
  await page.getByTestId('messages').getByText('Template · Callback (Hindi)').waitFor({ timeout: 4000 }); await ctx.close();
});
await flow('Inbox on a phone: list, open a conversation, back', async () => {
  const { ctx, page } = await open(390, 'light', '/inbox', 'admin');
  await page.getByTestId('thread-list').getByText('Rohan Deshmukh').click();
  await page.waitForURL('**/inbox/th1');
  await page.getByRole('link', { name: 'Back to conversations' }).click();
  await page.waitForURL(/\/inbox$/); await ctx.close();
});
await flow('Live AI call replays, pauses, and can be taken over', async () => {
  const { ctx, page } = await open(1440, 'light', '/ai-calling/calls/c1', 'admin');
  const lines = page.getByTestId('transcript').locator('li');
  const a = await lines.count(); await page.waitForTimeout(4500); const b = await lines.count();
  must(b > a, `transcript did not advance (${a} → ${b})`);
  await page.getByRole('button', { name: 'Pause replay' }).click();
  const c = await lines.count(); await page.waitForTimeout(2500); must((await lines.count()) === c, 'pause did not stop updates');
  await page.getByRole('button', { name: 'Take over' }).click();
  await page.getByText('You’ve taken over').waitFor(); await ctx.close();
});
await flow('Agent settings refuse a greeting without an AI disclosure', async () => {
  const { ctx, page } = await open(1440, 'light', '/ai-calling/agent', 'admin');
  await page.getByLabel('AI disclosure').fill('This call may be recorded.');
  await page.getByRole('button', { name: 'Save agent' }).click();
  await page.getByText('Say clearly that this is an AI or virtual assistant').waitFor({ timeout: 3000 });
  await page.getByLabel('AI disclosure').fill('I’m an AI assistant from Sahyadri Developers.');
  await page.getByRole('button', { name: 'Save agent' }).click();
  await page.getByText('Agent saved').waitFor({ timeout: 4000 }); await ctx.close();
});
await flow('Automation studio: two AI calls in a row are refused, then saved and test-run', async () => {
  const { ctx, page } = await open(1440, 'light', '/automations/a4', 'admin');
  await page.getByRole('button', { name: 'Add a step after step 3' }).click(); await page.getByRole('menuitem', { name: 'AI call' }).click();
  await page.getByRole('button', { name: 'Add a step after step 4' }).click(); await page.getByRole('menuitem', { name: 'AI call' }).click();
  await page.getByRole('button', { name: 'Save automation' }).click();
  await page.getByText('Put a wait between two AI calls').waitFor({ timeout: 3000 });
  await page.getByRole('button', { name: 'Remove step 5' }).click();
  await page.getByRole('button', { name: 'Save automation' }).click();
  await page.getByText('Automation saved').waitFor({ timeout: 4000 });
  await page.getByRole('button', { name: 'Test run' }).click();
  await page.getByText(/Test run finished/).waitFor({ timeout: 8000 });
  await page.screenshot({ path: resolve(OUT, 'flow-automation-1440.png'), fullPage: true }); await ctx.close();
});
await flow('An automation using an unapproved template can’t be switched on', async () => {
  const { ctx, page } = await open(390, 'light', '/automations/a4', 'admin');
  await page.getByTestId('step-0').getByLabel('Template').selectOption({ label: 'Price revision notice (awaiting approval)' });
  await page.getByText(/isn’t approved yet/).first().waitFor();
  await page.getByRole('button', { name: 'Save automation' }).click(); await page.getByText('Automation saved').waitFor({ timeout: 4000 });
  await page.getByRole('switch', { name: /Automation off/ }).click();
  await page.getByText('Couldn’t turn it on').waitFor({ timeout: 4000 }); await ctx.close();
});

// 5. axe
for (const [path, persona] of ROUTES) for (const theme of ['light', 'dark']) for (const width of [1440, 390]) {
  const { ctx, page } = await open(width, theme, path, persona, verifyOpts(path));
  const res = await new AxeBuilder({ page }).withTags(['wcag2a', 'wcag2aa', 'wcag21a', 'wcag21aa', 'wcag22aa']).analyze();
  const v = res.violations.map((x) => ({ id: x.id, impact: x.impact, nodes: x.nodes.length, sample: x.nodes.slice(0, 3).map((n) => n.target.join(' ')) }));
  report.axe.push({ path, theme, width, violations: v });
  if (v.length) fail.push(`axe ${path} ${theme} @${width}: ${v.map((x) => `${x.id}(${x.nodes}) ${x.sample[0]}`).join(', ')}`);
  await ctx.close();
}

if (report.consoleErrors.length) fail.push(`${report.consoleErrors.length} console errors`);
report.failures = fail;
writeFileSync(resolve(OUT, 'report.json'), JSON.stringify(report, null, 2));
await browser.close(); server.kill();
console.log(`routes: ${ROUTES.length}  screenshots: ${report.screenshots.length}  overflow issues: ${report.overflow.length}  shell: ${report.shell.filter((s) => s.ok).length}/${report.shell.length}  flows: ${report.flows.filter((f) => f.ok).length}/${report.flows.length}  axe runs: ${report.axe.length} (${report.axe.filter((a) => !a.violations.length).length} clean)`);
for (const s of report.shell) console.log(`  shell @${s.width}: ${s.ok ? 'PASS' : 'FAIL'} — ${s.notes.join('; ')}`);
for (const f of report.flows) console.log(`  flow: ${f.ok ? 'PASS' : 'FAIL'} — ${f.name}${f.error ? ' — ' + f.error : ''}`);
if (fail.length) { console.log('FAILURES:\n  ' + [...new Set(fail)].slice(0, 40).join('\n  ')); console.log(report.consoleErrors.slice(0, 8).join('\n')); process.exit(1); }
console.log('ALL CHECKS PASSED');
