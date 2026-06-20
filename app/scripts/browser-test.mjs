// Drive the real UI: click Reveal (expect green) and Forge (expect red rejection).
import puppeteer from 'puppeteer-core';

const CHROME = '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome';

const browser = await puppeteer.launch({ executablePath: CHROME, headless: 'new', args: ['--no-sandbox'] });
const page = await browser.newPage();
await page.setViewport({ width: 1400, height: 1700 });
const errors = [];
page.on('console', (m) => { console.log(`[console.${m.type()}]`, m.text()); });
page.on('pageerror', (e) => { errors.push('PAGEERROR ' + e.message); console.log('[pageerror]', e.message); });
page.on('requestfailed', (r) => console.log('[reqfail]', r.url(), r.failure()?.errorText));
page.on('response', async (r) => {
  if (r.url().includes('/rpc') && r.status() >= 400) console.log('[rpc-http]', r.status(), r.url());
});

await page.goto('http://localhost:5173/', { waitUntil: 'networkidle2' });

// surface any thrown error from the reveal path by injecting a logger
await page.evaluate(() => { window.addEventListener('unhandledrejection', (e) => console.log('UNHANDLED', String(e.reason))); });

function verifierText() {
  return page.$eval('[data-testid=verifier]', (el) => el.textContent || '');
}

// --- Click first Reveal ---
const revealBtns = await page.$$('button');
let revealed = false;
for (const b of revealBtns) {
  const txt = await (await b.getProperty('textContent')).jsonValue();
  if (txt.includes('Show a REAL')) { await b.click(); revealed = true; break; }
}
if (!revealed) { console.log('NO Reveal button found'); await browser.close(); process.exit(1); }

// wait for VERIFIED
let ok = false;
for (let i = 0; i < 40; i++) {
  const t = await verifierText();
  if (i === 4 || i === 12) console.log('  [verifier text @', i, ']', t.replace(/\s+/g, ' ').slice(0, 160));
  if (/VERIFIED/.test(t)) { ok = true; break; }
  if (/CAUGHT|EProofFailed|Could not verify/.test(t) && i > 5) break;
  await new Promise((r) => setTimeout(r, 500));
}
console.log(ok ? '✓ Reveal -> VERIFIED (green) on-chain' : '✗ Reveal did not reach VERIFIED');

// --- Click a Forge button ---
const btns2 = await page.$$('button');
let forged = false;
for (const b of btns2) {
  const txt = await (await b.getProperty('textContent')).jsonValue();
  if (txt.includes('Try to TRICK')) { await b.click(); forged = true; break; }
}
let failOk = false;
if (forged) {
  for (let i = 0; i < 40; i++) {
    const t = await verifierText();
    if (/CAUGHT|EProofFailed/.test(t)) { failOk = true; break; }
    await new Promise((r) => setTimeout(r, 500));
  }
}
console.log(failOk ? '✓ Forge -> PROOF FAILED (red), rejected on-chain' : '✗ Forge did not reach PROOF FAILED');

await page.screenshot({ path: '/tmp/tessera_live.png' });
console.log('console errors:', errors.length ? errors.slice(0, 5) : 'none');
await browser.close();
process.exit(ok && failOk ? 0 : 1);
