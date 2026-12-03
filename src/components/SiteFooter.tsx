import Link from "next/link";

export function SiteFooter() {
  return (
    <footer className="mt-20 border-t-2 border-[#6a0f1f] bg-black text-white">
      <div className="mx-auto max-w-6xl px-4 py-14 sm:px-8">
        <div className="flex flex-col justify-between gap-4 border-b border-white/15 pb-10 sm:flex-row sm:items-end">
          <div>
            <Link
              href="/"
              className="inline-flex items-center gap-2 text-lg font-semibold tracking-[-0.04em] text-white"
            >
              <span>roister</span>
              <span
                aria-hidden="true"
                className="inline-block h-1.5 w-1.5 rounded-full bg-[#6a0f1f]"
              />
            </Link>
            <p className="mt-2 max-w-sm text-xs leading-relaxed text-white/60">
              Editorial outbound qualification: streaming CSV intake, ICP
              scoring, and deterministic data hygiene.
            </p>
          </div>
          <Link
            href="/campaigns/new"
            className="inline-flex w-fit items-center border border-white/30 px-4 py-2 text-[11px] uppercase tracking-[0.14em] text-white transition-colors hover:border-white hover:bg-white hover:text-black"
          >
            Start a campaign
          </Link>
        </div>

        <div className="mt-10 grid grid-cols-1 gap-8 text-xs sm:grid-cols-3">
          <div>
            <p className="mb-3 text-[11px] uppercase tracking-[0.16em] text-white/45">
              contact
            </p>
            <p className="font-medium text-white">roister.ai</p>
            <p className="mt-1.5 text-white/65">hello@roister.ai</p>
          </div>

          <div>
            <p className="mb-3 text-[11px] uppercase tracking-[0.16em] text-white/45">
              pipeline
            </p>
            <ul className="space-y-2 text-white/70">
              <li>
                <Link href="/" className="transition-colors hover:text-white">
                  Campaigns
                </Link>
              </li>
              <li>
                <Link
                  href="/campaigns/new"
                  className="transition-colors hover:text-white"
                >
                  New campaign
                </Link>
              </li>
              <li>
                <Link
                  href="/settings"
                  className="transition-colors hover:text-white"
                >
                  Settings
                </Link>
              </li>
            </ul>
          </div>

          <div>
            <p className="mb-3 text-[11px] uppercase tracking-[0.16em] text-white/45">
              follow
            </p>
            <ul className="space-y-2 text-white/70">
              <li>Lead Qualification</li>
              <li>ICP Scoring</li>
              <li>Data Hygiene</li>
            </ul>
          </div>
        </div>

        <div className="mt-12 flex flex-col justify-between gap-2 border-t border-white/15 pt-6 text-[11px] text-white/45 sm:flex-row sm:items-center">
          <span>&copy; 2026 roister</span>
          <span>PostgreSQL &middot; Gemini &middot; Next.js</span>
        </div>
      </div>
    </footer>
  );
}
