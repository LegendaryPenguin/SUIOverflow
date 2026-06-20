import puppeteer from 'puppeteer-core';
const CHROME = '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome';
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

const browser = await puppeteer.launch({ executablePath: CHROME, headless: 'new', args: ['--no-sandbox'] });
const page = await browser.newPage();
await page.setViewport({ width: 1400, height: 1700 });
page.on('console', (m) => { if (m.type() === 'error') console.log('[err]', m.text()); });
page.on('pageerror', (e) => console.log('[pageerror]', e.message));

await page.goto('http://localhost:5173/', { waitUntil: 'networkidle2' });

async function refereeText() { try { return await page.$eval('[data-testid=referee]', (e) => e.textContent || ''); } catch { return ''; } }
async function bodyText() { return page.$eval('body', (e) => e.textContent || ''); }
async function clickByText(txt) {
  const btns = await page.$$('button');
  for (const b of btns) { const t = await (await b.getProperty('textContent')).jsonValue(); if (t.includes(txt)) { await b.click(); return true; } }
  return false;
}

// 1) wait for setup → commit (bid board populated)
let ready = false;
for (let i = 0; i < 60; i++) { const t = await bodyText(); if (/bid board/i.test(t) && /Rival/.test(t)) { ready = true; break; } await sleep(1000); }
console.log(ready ? '✓ setup complete, commit phase, rivals sealed' : '✗ setup did not complete');
await page.screenshot({ path: '/tmp/auction_commit.png' });

// 2) seal my bid (85)
const input = await page.$('input[type=number]');
if (input) { await input.click({ clickCount: 3 }); await input.type('85'); }
await clickByText('Seal my bid');
let sealed = false;
for (let i = 0; i < 20; i++) { if (/SEALED/i.test(await refereeText())) { sealed = true; break; } await sleep(700); }
console.log(sealed ? '✓ my bid sealed on-chain' : '✗ seal failed');

// 3) wait for reveal phase, reveal rivals
let reveal = false;
for (let i = 0; i < 40; i++) { if (await clickByText('Reveal rivals')) { reveal = true; break; } await sleep(1000); }
console.log(reveal ? '✓ reveal phase reached, revealed rivals' : '✗ never reached reveal');
await sleep(6000);
await page.screenshot({ path: '/tmp/auction_reveal.png' });

// 4) cheat FIRST (before honest reveal): try to change my bid
async function waitBusyClear() { for (let i = 0; i < 20; i++) { if (!/REVEALING|SEALING|CHEATING|⏳/.test(await refereeText())) return; await sleep(700); } }
await waitBusyClear();
if (await clickByText('Change my bid')) {
  let caught = false;
  for (let i = 0; i < 15; i++) { if (/CAUGHT|CHEAT|rejected/i.test(await refereeText())) { caught = true; break; } await sleep(700); }
  console.log(caught ? '✓ altered-bid cheat REJECTED on-chain' : '✗ cheat not rejected');
}

// 5) reveal my real bid honestly
await waitBusyClear();
await clickByText('Reveal MY real bid');
await sleep(4000);
const afterReveal = await bodyText();
console.log(/85/.test(afterReveal) ? '✓ my real bid (85) revealed' : '? my bid not visible');

// 5) wait for final + winner
let fin = false;
for (let i = 0; i < 45; i++) { const t = await bodyText(); if (/YOU WON|won|Auction over/i.test(t) && /Winning bid|result locked|Lock the result/i.test(t)) { fin = true; break; } await sleep(1000); }
await clickByText('Lock the result on-chain');
await sleep(3000);
await page.screenshot({ path: '/tmp/auction_final.png' });
console.log(fin ? '✓ reached final phase with a winner' : '? final phase check inconclusive');

await browser.close();
