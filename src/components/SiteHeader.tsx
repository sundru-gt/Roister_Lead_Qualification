import Link from "next/link";

interface SiteHeaderProps {
  active?: "campaigns" | "settings";
}

export function SiteHeader({ active = "campaigns" }: SiteHeaderProps) {
  return (
    <header className="sticky top-0 z-30 border-t-2 border-t-[#6a0f1f] border-b border-black/15 bg-white/95 backdrop-blur-sm">
      <div className="mx-auto flex h-16 max-w-6xl items-center justify-between px-4 sm:px-8">
        <div className="flex items-center gap-4">
          <Link
            href="/"
            className="inline-flex items-center gap-2 text-xl font-semibold tracking-[-0.04em] text-black"
          >
            <span>roister</span>
            <span
              aria-hidden="true"
              className="inline-block h-1.5 w-1.5 rounded-full bg-[#6a0f1f]"
            />
          </Link>
          <span className="hidden border-l border-black/15 pl-4 text-[10px] uppercase tracking-[0.18em] text-black/45 sm:inline-block">
            Lead qualification
          </span>
        </div>

        <nav aria-label="Primary" className="flex items-center gap-7 text-sm">
          <Link
            href="/"
            className={
              active === "campaigns"
                ? "border-b-2 border-[#6a0f1f] py-1 font-medium text-black"
                : "py-1 text-black/60 transition-colors hover:text-black"
            }
          >
            Campaigns
          </Link>
          <Link
            href="/settings"
            className={
              active === "settings"
                ? "border-b-2 border-[#6a0f1f] py-1 font-medium text-black"
                : "py-1 text-black/60 transition-colors hover:text-black"
            }
          >
            Settings
          </Link>
        </nav>
      </div>
    </header>
  );
}
