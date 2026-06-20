import { AnimatePresence, motion } from 'framer-motion';
import { useState } from 'react';
import { useAuction, type Referee } from './useAuction';

const INK = '#2a1a5e';
const GRAPE = '#7c5cfc';
const GREEN = '#0E9F6E';
const RED = '#E5193C';
const SUN = '#f5a623';

function FloatingProps() {
  const items = [
    { e: '🔨', top: '16%', left: '5%', cls: 'floaty' },
    { e: '⭐', top: '22%', left: '92%', cls: 'floaty-slow' },
    { e: '🔷', top: '64%', left: '3%', cls: 'floaty-slow' },
    { e: '✨', top: '70%', left: '94%', cls: 'floaty' },
  ];
  return <>{items.map((p, i) => <div key={i} aria-hidden className={`pointer-events-none absolute ${p.cls} text-4xl opacity-80`} style={{ top: p.top, left: p.left }}>{p.e}</div>)}</>;
}

function RefereePanel({ ref_, secondsLeft, phase }: { ref_: Referee; secondsLeft: number; phase: string }) {
  const color = ref_.kind === 'ok' ? GREEN : ref_.kind === 'reject' ? RED : INK;
  const icon = ref_.kind === 'ok' ? '✅' : ref_.kind === 'reject' ? '🛑' : ref_.kind === 'working' ? '⏳' : '⚖️';
  const bg = ref_.kind === 'ok' ? '#eafff4' : ref_.kind === 'reject' ? '#ffecef' : '#fff';
  return (
    <div data-testid="referee" className="card p-6 sticky top-6" style={{ background: bg, borderColor: color }}>
      <div className="chip text-[var(--color-grape)]">on-chain referee</div>
      {phase !== 'final' && phase !== 'setup' && (
        <div className="mt-2">
          <div className="chip" style={{ color: phase === 'commit' ? GRAPE : SUN }}>{phase === 'commit' ? 'bidding closes in' : 'reveals close in'}</div>
          <div className="font-pixel text-3xl" style={{ color: phase === 'commit' ? GRAPE : SUN }}>{`0:${String(secondsLeft).padStart(2, '0')}`}</div>
        </div>
      )}
      <AnimatePresence mode="wait">
        <motion.div key={ref_.title} initial={{ scale: 0.9, opacity: 0 }} animate={{ scale: 1, opacity: 1 }} exit={{ opacity: 0 }} transition={{ duration: 0.2 }} className="mt-3">
          <div className="text-5xl">{icon}</div>
          <div className="display text-3xl mt-1" style={{ color }}>{ref_.title}</div>
          <p className="font-bold text-base mt-2 leading-snug min-h-[4rem]">{ref_.message}</p>
        </motion.div>
      </AnimatePresence>
    </div>
  );
}

export default function App() {
  const a = useAuction();
  const [bid, setBid] = useState(85);
  const labelFor = (addr: string) => a.slotLabels().find((s) => s.address === addr);

  if (a.phase === 'setup' || a.phase === 'error') {
    return (
      <div className="bg-tessera min-h-screen grid place-items-center px-6">
        <div className="card p-10 text-center max-w-lg">
          <div className="text-6xl floaty">🔨</div>
          <h1 className="display text-4xl mt-4">{a.phase === 'error' ? 'Hmm.' : 'Setting up your auction…'}</h1>
          <p className="font-bold mt-3 opacity-80">{a.setupMsg}</p>
          {a.phase === 'setup' && <div className="chip mt-4 text-[var(--color-grape)]">funding bidders · sealing rival bids · creating on-chain</div>}
        </div>
      </div>
    );
  }

  const bids = a.view?.bids ?? [];
  const highest = a.view?.highestBid ?? 0;
  const leadAmount = Math.max(0, ...bids.filter((b) => b.revealed != null).map((b) => b.revealed as number));
  const youWon = a.phase === 'final' && a.view?.winner === a.youAddress && highest > 0;

  return (
    <div className="bg-tessera min-h-screen pb-10">
      <div className="sr-only" aria-live="assertive">{a.referee.title}. {a.referee.message}</div>

      <header className="relative overflow-hidden">
        <FloatingProps />
        <div className="max-w-6xl mx-auto px-6 pt-10 pb-8">
          <span className="chip bg-white inline-block px-3 py-1 rounded-full border-[3px] border-[var(--color-ink)]">Sui Overflow · Walrus track</span>
          <h1 className="display text-5xl md:text-6xl mt-4">Sealed-bid auctions <span style={{ color: GRAPE }}>nobody can rig</span>.</h1>
          <p className="text-lg md:text-xl font-extrabold max-w-2xl mt-3">
            Everyone bids in secret. The auctioneer can’t peek, can’t change a bid, and can’t sneak one in late — because the blockchain enforces it, not a person you have to trust.
          </p>
        </div>
      </header>

      {/* PHASE BANNER */}
      <section className="bg-[#fffaf0] border-y-[3px] border-[var(--color-ink)]">
        <div className="max-w-6xl mx-auto px-6 py-4 flex items-center justify-between gap-4 flex-wrap">
          <div className="flex items-center gap-3">
            <span className="text-3xl">{a.phase === 'commit' ? '🤫' : a.phase === 'reveal' ? '🔓' : '🏁'}</span>
            <div>
              <div className="display text-2xl">
                {a.phase === 'commit' ? 'Bidding open — bids are sealed' : a.phase === 'reveal' ? 'Bidding closed — reveal time' : 'Auction over'}
              </div>
              <div className="font-bold text-sm opacity-70">
                {a.phase === 'commit' ? 'Lock your secret bid before the clock hits zero.' : a.phase === 'reveal' ? 'Open the sealed bids — each is checked on-chain.' : 'The highest valid bid won, provably.'}
              </div>
            </div>
          </div>
          {a.phase !== 'final' && (
            <div className="text-right">
              <div className="chip" style={{ color: a.phase === 'commit' ? GRAPE : SUN }}>{a.phase === 'commit' ? 'closes in' : 'reveals close'}</div>
              <div className="font-pixel text-3xl" style={{ color: a.phase === 'commit' ? GRAPE : SUN }}>{`0:${String(a.secondsLeft).padStart(2, '0')}`}</div>
            </div>
          )}
        </div>
      </section>

      <main className="max-w-6xl mx-auto px-6 py-8 grid grid-cols-1 lg:grid-cols-[1.6fr_1fr] gap-6">
        <div className="space-y-4">
          {/* LOT */}
          <div className="card p-5 flex items-center gap-4">
            <div className="text-5xl">🖼️</div>
            <div className="flex-1">
              <div className="display text-2xl">Lot #1 — “Aurora”</div>
              <div className="font-bold text-sm opacity-70">1/1 generative artwork · listing stored on Walrus</div>
            </div>
            {a.listingBlob && <a className="chip text-[var(--color-grape)] underline" href={`${a.walrusAggregator}/v1/blobs/${a.listingBlob}`} target="_blank" rel="noreferrer">view listing ↗</a>}
          </div>

          {/* BID BOARD */}
          <div className="card overflow-hidden">
            <div className="px-5 py-3 border-b-[3px] border-[var(--color-ink)] bg-[#f5f0ff] display text-xl">📜 The bid board</div>
            <div>
              {bids.length === 0 && <div className="px-5 py-6 font-bold opacity-60">No bids yet…</div>}
              {bids.map((b, i) => {
                const who = labelFor(b.bidder);
                const isYou = who?.isYou;
                const revealed = b.revealed !== null;
                const isWinner = revealed && b.revealed === leadAmount && leadAmount > 0 && (a.phase === 'reveal' || a.phase === 'final');
                return (
                  <motion.div key={i} initial={{ opacity: 0, y: 6 }} animate={{ opacity: 1, y: 0 }} className={`px-5 py-3 border-b-2 border-[#efe9fb] flex items-center justify-between ${isWinner ? 'bg-[#eafff4]' : ''}`}>
                    <div className="flex items-center gap-3">
                      <span className="text-2xl">{isYou ? '🧑‍💻' : '🤖'}</span>
                      <div>
                        <div className="font-extrabold">{who?.label ?? `${b.bidder.slice(0, 8)}…`}</div>
                        <div className="chip opacity-60">{revealed ? 'revealed' : 'sealed'}</div>
                      </div>
                    </div>
                    <div className="text-right">
                      {revealed ? (
                        <motion.div initial={{ filter: 'blur(8px)', opacity: 0 }} animate={{ filter: 'blur(0)', opacity: 1 }} className="display text-2xl" style={{ color: isWinner ? GREEN : INK }}>
                          {b.revealed} {isWinner && '🏆'}
                        </motion.div>
                      ) : (
                        <div className="display text-2xl flex items-center gap-2" style={{ color: GRAPE }}>🔒 <span className="redacted inline-block h-5 w-20 align-middle" /></div>
                      )}
                    </div>
                  </motion.div>
                );
              })}
            </div>
          </div>

          {/* ACTIONS */}
          <div className="card p-5">
            {a.phase === 'commit' && (
              a.youHaveBid ? (
                <div className="font-bold">Your bid is sealed 🔒 — wait for the clock, then reveal.</div>
              ) : (
                <div className="flex items-end gap-3 flex-wrap">
                  <label className="block">
                    <span className="chip text-[var(--color-grape)] block mb-1">your secret bid</span>
                    <input type="number" value={bid} onChange={(e) => setBid(Number(e.target.value))} className="border-[3px] border-[var(--color-ink)] rounded-xl px-4 py-2 text-xl font-extrabold w-40 focus-ring" />
                  </label>
                  <button className="btn btn-go focus-ring" disabled={a.busy} onClick={() => a.sealMyBid(bid)}>Seal my bid 🔒</button>
                  <span className="font-bold text-sm opacity-60">Nobody can see this number until reveal.</span>
                </div>
              )
            )}
            {a.phase === 'reveal' && (
              <div className="space-y-3">
                <div className="flex gap-3 flex-wrap items-center">
                  <button className="btn btn-ghost focus-ring" disabled={a.busy} onClick={a.revealRivals}>1 · Reveal rivals’ bids 🔓</button>
                  <button className="btn btn-go focus-ring" disabled={a.busy} onClick={a.revealMine}>2 · Reveal MY real bid ✓</button>
                </div>
                <div className="flex gap-3 flex-wrap items-center pt-2 border-t-2 border-dashed" style={{ borderColor: '#e7dffb' }}>
                  <span className="chip text-[var(--color-grape)]">or try to cheat 😈</span>
                  <button className="btn btn-primary focus-ring" disabled={a.busy} onClick={a.tryAlterBid} title="Try to reveal a different number than you sealed">Change my bid ✗</button>
                  <button className="btn btn-primary focus-ring" disabled={a.busy} onClick={a.tryLateBid} title="Try to bid after the deadline">Bid late ✗</button>
                </div>
              </div>
            )}
            {a.phase === 'final' && (
              <div className="text-center py-2">
                <div className="display text-4xl" style={{ color: youWon ? GREEN : INK }}>{youWon ? '🏆 YOU WON!' : highest > 0 ? `${labelFor(a.view?.winner ?? '')?.label ?? 'A rival'} won` : 'No valid bids'}</div>
                <div className="font-extrabold mt-1">{highest > 0 ? `Winning bid: ${highest}` : ''}</div>
                {!a.view?.finalized && <button className="btn btn-sun focus-ring mt-3" disabled={a.busy} onClick={a.finalizeAuction}>Lock the result on-chain</button>}
                {a.view?.finalized && <div className="chip mt-2" style={{ color: GREEN }}>● result locked on-chain forever</div>}
              </div>
            )}
          </div>

          <details className="card p-5">
            <summary className="display text-lg cursor-pointer focus-ring">🔧 Technical details</summary>
            <div className="font-mono text-xs break-all mt-3 space-y-1 opacity-80">
              <div><b>auction object:</b> {a.auctionId}</div>
              <div><b>package:</b> {a.packageId}</div>
              <div><b>walrus listing:</b> {a.listingBlob}</div>
              <div>commitment = blake2b256(amount ‖ salt ‖ bidder) · phases enforced by Sui Clock · verified on-chain in Move</div>
            </div>
          </details>
        </div>

        <div className="hidden lg:block"><RefereePanel ref_={a.referee} secondsLeft={a.secondsLeft} phase={a.phase} /></div>
      </main>

      {/* HOW IT WORKS */}
      <section className="bg-[#fffaf0] border-t-[3px] border-[var(--color-ink)]">
        <div className="max-w-6xl mx-auto px-6 py-12">
          <h2 className="display text-4xl">Why you can trust it</h2>
          <div className="grid md:grid-cols-3 gap-5 mt-6">
            {[
              { n: '1', t: 'Bids are sealed', d: 'You commit only a fingerprint of your bid. The number is invisible to everyone — including the auctioneer.' },
              { n: '2', t: 'The clock is law', d: 'Sui’s on-chain clock closes bidding. No one — not even the seller — can extend it or slip in a late bid.' },
              { n: '3', t: 'No take-backs', d: 'At reveal, the chain re-checks each bid against its seal. Change a digit and it’s rejected. Highest valid bid wins.' },
            ].map((s) => (
              <div key={s.n} className="card p-5">
                <div className="display text-3xl text-[var(--color-grape)]">{s.n}</div>
                <div className="display text-2xl mt-1">{s.t}</div>
                <p className="font-semibold mt-2 opacity-80">{s.d}</p>
              </div>
            ))}
          </div>
        </div>
      </section>
    </div>
  );
}
