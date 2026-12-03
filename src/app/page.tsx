import Link from "next/link";
import { SiteFooter } from "@/components/SiteFooter";
import { SiteHeader } from "@/components/SiteHeader";
import { listCampaigns } from "@/server/campaigns";

export const dynamic = "force-dynamic";

function formatDate(date: Date): string {
  return new Intl.DateTimeFormat("en-US", {
    month: "short",
    day: "numeric",
    year: "numeric",
  }).format(date);
}

function formatStatus(status: string): string {
  switch (status) {
    case "completed":
      return "Completed";
    case "processing":
      return "Processing";
    case "stopped":
      return "Stopped";
    case "failed":
      return "Failed";
    default:
      return "Pending";
  }
}

export default async function CampaignsDashboardPage() {
  const { campaigns, stats } = await listCampaigns();

  return (
    <div className="flex min-h-screen flex-col bg-white text-black">
      <SiteHeader active="campaigns" />

      <main className="mx-auto w-full max-w-6xl flex-1 px-4 py-12 sm:px-8">
        <div className="flex flex-col justify-between gap-6 border-b border-black/15 pb-8 sm:flex-row sm:items-end">
          <div>
            <p className="text-[11px] uppercase tracking-[0.14em] text-black/55">
              Lead qualification pipeline
            </p>
            <h1 className="mt-2 text-3xl font-normal tracking-[-0.03em] text-black sm:text-4xl">
              Campaigns
            </h1>
          </div>
          <Link
            href="/campaigns/new"
            className="inline-flex items-center justify-center bg-black px-5 py-2.5 text-sm font-medium text-white transition-opacity hover:opacity-85"
          >
            New campaign
          </Link>
        </div>

        <section
          aria-label="Campaign totals"
          className="mt-8 grid grid-cols-2 border border-black/15 sm:grid-cols-4"
        >
          <div className="border-b border-r border-black/15 p-5 sm:border-b-0">
            <p className="text-[11px] uppercase tracking-[0.14em] text-black/55">
              Campaigns
            </p>
            <p className="mt-2 text-2xl font-normal tracking-tight text-black">
              {stats.totalCampaigns.toLocaleString()}
            </p>
          </div>
          <div className="border-b border-black/15 p-5 sm:border-b-0 sm:border-r">
            <p className="text-[11px] uppercase tracking-[0.14em] text-black/55">
              Imported leads
            </p>
            <p className="mt-2 text-2xl font-normal tracking-tight text-black">
              {stats.totalImported.toLocaleString()}
            </p>
          </div>
          <div className="border-r border-black/15 p-5">
            <p className="text-[11px] uppercase tracking-[0.14em] text-black/55">
              Qualified leads
            </p>
            <p className="mt-2 text-2xl font-normal tracking-tight text-[#6a0f1f]">
              {stats.totalQualified.toLocaleString()}
            </p>
          </div>
          <div className="p-5">
            <p className="text-[11px] uppercase tracking-[0.14em] text-black/55">
              Active jobs
            </p>
            <p className="mt-2 text-2xl font-normal tracking-tight text-black">
              {stats.activeCount.toLocaleString()}
            </p>
          </div>
        </section>

        <section aria-label="Campaign list" className="mt-10">
          <div className="grid grid-cols-1 gap-5 sm:grid-cols-2 lg:grid-cols-3">
            {campaigns.map((campaign) => {
              const isCompleted = campaign.status === "completed";
              return (
                <Link
                  key={campaign.id}
                  href={`/campaigns/${campaign.id}`}
                  className="group flex flex-col justify-between border border-black/15 bg-white p-6 transition-colors hover:border-black"
                >
                  <div>
                    <div className="flex items-center justify-between gap-3">
                      <span className="text-[11px] uppercase tracking-[0.14em] text-black/50">
                        {formatDate(campaign.createdAt)}
                      </span>
                      <span
                        className={
                          isCompleted
                            ? "border border-[#6a0f1f] px-2 py-0.5 text-[11px] uppercase tracking-[0.1em] text-[#6a0f1f]"
                            : "border border-black/25 px-2 py-0.5 text-[11px] uppercase tracking-[0.1em] text-black"
                        }
                      >
                        {formatStatus(campaign.status)}
                      </span>
                    </div>
                    <h2 className="mt-4 text-lg font-medium tracking-[-0.02em] text-black group-hover:underline">
                      {campaign.name}
                    </h2>
                    <p className="mt-1 truncate text-xs text-black/55">
                      {campaign.csvFilename}
                    </p>
                  </div>

                  <div className="mt-6 flex items-baseline justify-between border-t border-black/10 pt-4 text-xs">
                    <div>
                      <span className="text-black/55">Imported </span>
                      <span className="font-medium text-black">
                        {campaign.totalImported.toLocaleString()}
                      </span>
                    </div>
                    <div>
                      <span className="text-black/55">Qualified </span>
                      <span className="font-medium text-[#6a0f1f]">
                        {campaign.finalQualifiedCount.toLocaleString()}
                      </span>
                    </div>
                  </div>
                </Link>
              );
            })}

            <Link
              href="/campaigns/new"
              className="flex min-h-[190px] flex-col items-center justify-center border border-dashed border-black/30 bg-white p-6 text-center transition-colors hover:border-black"
            >
              <span className="text-3xl font-light leading-none text-black">
                +
              </span>
              <span className="mt-3 text-[11px] uppercase tracking-[0.14em] text-black/70">
                New campaign
              </span>
            </Link>
          </div>
        </section>
      </main>

      <SiteFooter />
    </div>
  );
}
