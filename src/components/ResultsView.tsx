"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import Link from "next/link";
import type { campaigns, ImportErrorEntry, jobs } from "@/db/schema";
import type { LeadFilter, LeadsQueryResult } from "@/server/campaigns";

interface ResultsViewProps {
  campaign: typeof campaigns.$inferSelect;
  job: typeof jobs.$inferSelect | null;
}

function FitBadge({ value }: { value: "fit" | "no_fit" | null }) {
  if (value === "fit") {
    return (
      <span className="inline-block border border-[#6a0f1f] px-2 py-0.5 text-[11px] uppercase tracking-[0.08em] text-[#6a0f1f]">
        Fit
      </span>
    );
  }
  if (value === "no_fit") {
    return (
      <span className="inline-block border border-black/20 px-2 py-0.5 text-[11px] uppercase tracking-[0.08em] text-black/55">
        No fit
      </span>
    );
  }
  return <span className="text-xs text-black/35">&mdash;</span>;
}

export function ResultsView({ campaign, job }: ResultsViewProps) {
  const [tab, setTab] = useState<"overview" | "leads">("overview");
  const [filter, setFilter] = useState<LeadFilter>("all");
  const [searchInput, setSearchInput] = useState("");
  const [searchQuery, setSearchQuery] = useState("");
  const [page, setPage] = useState(1);
  const [leadsData, setLeadsData] = useState<LeadsQueryResult | null>(null);
  const [loadingLeads, setLoadingLeads] = useState(false);
  const [leadsError, setLeadsError] = useState<string | null>(null);
  const cacheRef = useRef<Map<string, LeadsQueryResult>>(new Map());
  const inflightRef = useRef<Set<string>>(new Set());

  const getKnownTotal = useCallback(
    (targetFilter: LeadFilter, targetSearch: string): number | undefined => {
      if (targetSearch.trim()) {
        const page1 = cacheRef.current.get(
          `${targetFilter}|${targetSearch.trim()}|1`
        );
        return page1?.total;
      }
      if (campaign.status !== "completed") return undefined;
      if (targetFilter === "all") return campaign.totalImported;
      if (targetFilter === "qualified") return campaign.finalQualifiedCount;
      return Math.max(0, campaign.totalImported - campaign.finalQualifiedCount);
    },
    [campaign.finalQualifiedCount, campaign.status, campaign.totalImported]
  );

  const fetchLeadsPage = useCallback(
    async (
      targetFilter: LeadFilter,
      targetSearch: string,
      targetPage: number,
      signal?: AbortSignal
    ): Promise<LeadsQueryResult> => {
      const normalizedSearch = targetSearch.trim();
      const key = `${targetFilter}|${normalizedSearch}|${targetPage}`;
      const cached = cacheRef.current.get(key);
      if (cached) return cached;

      const params = new URLSearchParams({
        filter: targetFilter,
        search: normalizedSearch,
        page: String(targetPage),
        pageSize: "25",
      });

      const knownTotal = getKnownTotal(targetFilter, normalizedSearch);
      if (knownTotal !== undefined) {
        params.set("knownTotal", String(knownTotal));
      }

      if (targetPage > 1) {
        const prev = cacheRef.current.get(
          `${targetFilter}|${normalizedSearch}|${targetPage - 1}`
        );
        const lastRow = prev?.items[prev.items.length - 1];
        if (lastRow) {
          params.set("afterRowIndex", String(lastRow.rowIndex));
        }
      }

      const res = await fetch(
        `/api/campaigns/${campaign.id}/leads?${params.toString()}`,
        { signal }
      );
      const json = (await res.json()) as LeadsQueryResult & { error?: string };
      if (!res.ok) throw new Error(json.error ?? "Failed to load leads");
      cacheRef.current.set(key, json);
      return json;
    },
    [campaign.id, getKnownTotal]
  );

  const prefetchPage = useCallback(
    (targetFilter: LeadFilter, targetSearch: string, targetPage: number) => {
      const normalizedSearch = targetSearch.trim();
      const key = `${targetFilter}|${normalizedSearch}|${targetPage}`;
      if (cacheRef.current.has(key) || inflightRef.current.has(key)) return;
      inflightRef.current.add(key);
      void fetchLeadsPage(targetFilter, normalizedSearch, targetPage)
        .catch(() => {})
        .finally(() => {
          inflightRef.current.delete(key);
        });
    },
    [fetchLeadsPage]
  );

  useEffect(() => {
    const timer = setTimeout(() => {
      setSearchQuery(searchInput);
      setPage(1);
    }, 200);
    return () => clearTimeout(timer);
  }, [searchInput]);

  useEffect(() => {
    if (tab !== "leads") return;
    const normalizedSearch = searchQuery.trim();
    const key = `${filter}|${normalizedSearch}|${page}`;
    const cached = cacheRef.current.get(key);

    if (cached) {
      setLeadsData(cached);
      setLoadingLeads(false);
      setLeadsError(null);
      if (cached.page < cached.totalPages) {
        prefetchPage(filter, normalizedSearch, cached.page + 1);
      }
      if (!normalizedSearch) {
        for (const f of ["all", "qualified", "dropped"] as const) {
          if (f !== filter) prefetchPage(f, "", 1);
        }
      }
      return;
    }

    const controller = new AbortController();
    setLoadingLeads(true);
    setLeadsError(null);

    fetchLeadsPage(filter, normalizedSearch, page, controller.signal)
      .then((json) => {
        if (controller.signal.aborted) return;
        setLeadsData(json);
        if (json.page < json.totalPages) {
          prefetchPage(filter, normalizedSearch, json.page + 1);
        }
        if (!normalizedSearch) {
          for (const f of ["all", "qualified", "dropped"] as const) {
            if (f !== filter) prefetchPage(f, "", 1);
          }
        }
      })
      .catch((err) => {
        if (controller.signal.aborted) return;
        setLeadsError(
          err instanceof Error ? err.message : "Failed to load leads"
        );
      })
      .finally(() => {
        if (!controller.signal.aborted) setLoadingLeads(false);
      });

    return () => {
      controller.abort();
    };
  }, [fetchLeadsPage, filter, page, prefetchPage, searchQuery, tab]);

  const importErrors: ImportErrorEntry[] = job?.importErrors ?? [];

  return (
    <div className="space-y-8">
      <div className="flex flex-col justify-between gap-4 border-b border-black/15 pb-6 sm:flex-row sm:items-end">
        <div>
          <Link
            href="/"
            className="text-[11px] uppercase tracking-[0.14em] text-black/55 hover:text-black"
          >
            &larr; Campaigns
          </Link>
          <h1 className="mt-2 text-3xl font-normal tracking-[-0.03em] text-black">
            {campaign.name}
          </h1>
          <p className="mt-1 text-xs text-black/55">
            {campaign.csvFilename} &middot; {campaign.icpFilename}
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-3">
          <Link
            href={`/campaigns/${campaign.id}/prompts`}
            className="border border-black/25 bg-white px-4 py-2 text-sm text-black transition-colors hover:border-black"
          >
            Prompts
          </Link>
          <a
            href={`/api/campaigns/${campaign.id}/export`}
            className="bg-black px-5 py-2 text-sm font-medium text-white transition-opacity hover:opacity-85"
          >
            Export CSV
          </a>
        </div>
      </div>

      <div className="flex gap-8 border-b border-black/15 text-sm">
        <button
          type="button"
          onClick={() => setTab("overview")}
          className={
            tab === "overview"
              ? "border-b-2 border-black pb-3 font-medium text-black"
              : "pb-3 text-black/55 hover:text-black"
          }
        >
          Overview
        </button>
        <button
          type="button"
          onClick={() => setTab("leads")}
          className={
            tab === "leads"
              ? "border-b-2 border-black pb-3 font-medium text-black"
              : "pb-3 text-black/55 hover:text-black"
          }
        >
          Leads
        </button>
      </div>

      {tab === "overview" ? (
        <div className="space-y-8">
          <div className="grid grid-cols-1 gap-6 md:grid-cols-3">
            <div className="border border-[#6a0f1f] bg-white p-6">
              <p className="text-[11px] uppercase tracking-[0.14em] text-black/60">
                Final qualified leads
              </p>
              <p className="mt-3 text-5xl font-normal tracking-[-0.03em] text-[#6a0f1f]">
                {campaign.finalQualifiedCount.toLocaleString()}
              </p>
              <p className="mt-2 text-xs text-black/55">
                Passed company fit, title fit, and post-fit data checks
              </p>
            </div>

            <div className="grid grid-cols-2 border border-black/15 md:col-span-2">
              <div className="border-b border-r border-black/15 p-5">
                <p className="text-[11px] uppercase tracking-[0.14em] text-black/55">
                  Total imported
                </p>
                <p className="mt-2 text-2xl font-normal text-black">
                  {campaign.totalImported.toLocaleString()}
                </p>
              </div>
              <div className="border-b border-black/15 p-5">
                <p className="text-[11px] uppercase tracking-[0.14em] text-black/55">
                  Remaining after preprocessing
                </p>
                <p className="mt-2 text-2xl font-normal text-black">
                  {campaign.remainingAfterPreprocess.toLocaleString()}
                </p>
              </div>
              <div className="border-r border-black/15 p-5">
                <p className="text-[11px] uppercase tracking-[0.14em] text-black/55">
                  Company fit
                </p>
                <p className="mt-2 text-2xl font-normal text-black">
                  {campaign.companyFitCount.toLocaleString()}
                </p>
              </div>
              <div className="p-5">
                <p className="text-[11px] uppercase tracking-[0.14em] text-black/55">
                  Title fit
                </p>
                <p className="mt-2 text-2xl font-normal text-black">
                  {campaign.titleFitCount.toLocaleString()}
                </p>
              </div>
            </div>
          </div>

          <section
            aria-label="Processing summary"
            className="border border-black/15 bg-white"
          >
            <div className="border-b border-black/15 px-6 py-4">
              <p className="text-[11px] uppercase tracking-[0.14em] text-black/60">
                Processing summary
              </p>
            </div>
            <dl className="divide-y divide-black/10 text-sm">
              {[
                ["Total imported leads", campaign.totalImported],
                ["Blank emails dropped", campaign.blankEmailCount],
                ["Malformed emails dropped", campaign.malformedEmailCount],
                ["Duplicate emails dropped", campaign.duplicateEmailCount],
                [
                  "Remaining after preprocessing",
                  campaign.remainingAfterPreprocess,
                ],
                ["Company fit", campaign.companyFitCount],
                ["Company no fit", campaign.companyNoFitCount],
                ["Title fit", campaign.titleFitCount],
                ["Title no fit", campaign.titleNoFitCount],
                ["Personal-email drops", campaign.personalEmailDroppedCount],
                ["Domain-mismatch drops", campaign.domainMismatchDroppedCount],
                ["Final qualified leads", campaign.finalQualifiedCount],
              ].map(([label, count]) => (
                <div
                  key={String(label)}
                  className="flex items-center justify-between px-6 py-3.5"
                >
                  <dt className="text-black/75">{label}</dt>
                  <dd
                    className={
                      label === "Final qualified leads"
                        ? "font-medium text-[#6a0f1f]"
                        : "font-medium text-black"
                    }
                  >
                    {Number(count).toLocaleString()}
                  </dd>
                </div>
              ))}
              {campaign.parseErrorCount > 0 && (
                <div className="flex items-center justify-between px-6 py-3.5">
                  <dt className="text-black/75">
                    Unparseable CSV rows skipped
                  </dt>
                  <dd className="font-medium text-[#6a0f1f]">
                    {campaign.parseErrorCount.toLocaleString()}
                  </dd>
                </div>
              )}
            </dl>
          </section>

          {importErrors.length > 0 && (
            <section className="border border-black/15 bg-white p-6">
              <p className="text-[11px] uppercase tracking-[0.14em] text-black/60">
                Recorded CSV import errors
              </p>
              <ul className="mt-3 space-y-1 text-xs text-black/70">
                {importErrors.slice(0, 10).map((err, i) => (
                  <li key={`${err.row}-${i}`}>
                    Row {err.row}: {err.message}
                  </li>
                ))}
              </ul>
            </section>
          )}
        </div>
      ) : (
        <div className="space-y-5">
          <div className="flex flex-col justify-between gap-4 sm:flex-row sm:items-center">
            <input
              type="search"
              value={searchInput}
              onChange={(e) => setSearchInput(e.target.value)}
              placeholder="Search name, email, company, title..."
              className="w-full border border-black/25 bg-white px-4 py-2 text-sm text-black placeholder:text-black/35 focus:border-black focus:outline-none sm:max-w-sm"
            />

            <div className="flex items-center gap-2 text-xs">
              {(["all", "qualified", "dropped"] as const).map((option) => (
                <button
                  key={option}
                  type="button"
                  onClick={() => {
                    setFilter(option);
                    setPage(1);
                  }}
                  className={
                    filter === option
                      ? "border border-black bg-black px-3.5 py-1.5 uppercase tracking-[0.1em] text-white"
                      : "border border-black/25 bg-white px-3.5 py-1.5 uppercase tracking-[0.1em] text-black hover:border-black"
                  }
                >
                  {option}
                </button>
              ))}
            </div>
          </div>

          {leadsError && (
            <div
              role="alert"
              className="border border-[#6a0f1f] px-4 py-3 text-sm text-[#6a0f1f]"
            >
              {leadsError}
            </div>
          )}

          <div
            className={
              loadingLeads && leadsData
                ? "overflow-x-auto border border-black/15 opacity-60 transition-opacity"
                : "overflow-x-auto border border-black/15 transition-opacity"
            }
          >
            <table className="w-full min-w-[680px] border-collapse text-left text-sm">
              <thead>
                <tr className="border-b border-black/15 bg-black/[0.02] text-[11px] uppercase tracking-[0.12em] text-black/60">
                  <th className="px-4 py-3 font-medium">Name</th>
                  <th className="px-4 py-3 font-medium">Email</th>
                  <th className="px-4 py-3 font-medium">Company</th>
                  <th className="px-4 py-3 font-medium">Company fit</th>
                  <th className="px-4 py-3 font-medium">Title fit</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-black/10">
                {loadingLeads && !leadsData ? (
                  <tr>
                    <td
                      colSpan={5}
                      className="px-4 py-8 text-center text-xs text-black/55"
                    >
                      Loading leads...
                    </td>
                  </tr>
                ) : leadsData && leadsData.items.length > 0 ? (
                  leadsData.items.map((lead) => (
                    <tr key={lead.id} className="hover:bg-black/[0.015]">
                      <td className="px-4 py-3 text-black">
                        <div>{lead.fullName || lead.firstName || "—"}</div>
                        {lead.title && (
                          <div className="text-xs text-black/50">
                            {lead.title}
                          </div>
                        )}
                      </td>
                      <td className="px-4 py-3 text-black/80">
                        <div>{lead.email || "—"}</div>
                        {lead.dropReason && (
                          <div className="text-[11px] text-black/50">
                            {lead.dropReason}
                          </div>
                        )}
                      </td>
                      <td className="px-4 py-3 text-black">
                        {lead.companyName || "—"}
                      </td>
                      <td className="px-4 py-3">
                        <FitBadge value={lead.companyFit} />
                      </td>
                      <td className="px-4 py-3">
                        <FitBadge value={lead.titleFit} />
                      </td>
                    </tr>
                  ))
                ) : (
                  <tr>
                    <td
                      colSpan={5}
                      className="px-4 py-8 text-center text-xs text-black/55"
                    >
                      No leads match this filter.
                    </td>
                  </tr>
                )}
              </tbody>
            </table>
          </div>

          {leadsData && (
            <div className="flex items-center justify-between text-xs text-black/65">
              <span>
                Page {leadsData.page} of {leadsData.totalPages} (
                {leadsData.total.toLocaleString()} leads)
              </span>
              <div className="flex gap-2">
                <button
                  type="button"
                  disabled={page <= 1}
                  onClick={() => setPage((p) => Math.max(1, p - 1))}
                  className="border border-black/25 px-3 py-1.5 text-black hover:border-black disabled:opacity-30"
                >
                  Previous
                </button>
                <button
                  type="button"
                  disabled={page >= leadsData.totalPages}
                  onClick={() =>
                    setPage((p) => Math.min(leadsData.totalPages, p + 1))
                  }
                  className="border border-black/25 px-3 py-1.5 text-black hover:border-black disabled:opacity-30"
                >
                  Next
                </button>
              </div>
            </div>
          )}
        </div>
      )}
    </div>
  );
}
