"use client";

import { useEffect, useRef, useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { WORKER_COUNT } from "@/lib/constants";
import type { ProgressSnapshot } from "@/server/pipeline";

const STAGES = [
  { key: "import", label: "Import" },
  { key: "clean", label: "Clean" },
  { key: "company_fit", label: "Company fit" },
  { key: "title_fit", label: "Title fit" },
  { key: "finalise", label: "Finalise" },
] as const;

function getStageIndex(stage: string): number {
  if (stage === "completed") return STAGES.length;
  return STAGES.findIndex((s) => s.key === stage);
}

export function ProcessingView({
  initialSnapshot,
}: {
  initialSnapshot: ProgressSnapshot;
}) {
  const router = useRouter();
  const [snapshot, setSnapshot] = useState<ProgressSnapshot>(initialSnapshot);
  const [actionBusy, setActionBusy] = useState(false);
  const [error, setError] = useState<string | null>(
    initialSnapshot.job.errorMessage ?? null
  );

  const mountedRef = useRef(true);
  const activeWorkersRef = useRef(0);
  const statusRef = useRef(initialSnapshot.job.status);

  const campaignId = snapshot.campaign.id;
  const activeStageIndex = getStageIndex(snapshot.job.currentStage);

  useEffect(() => {
    mountedRef.current = true;
    statusRef.current = snapshot.job.status;

    async function runWorker() {
      if (activeWorkersRef.current >= WORKER_COUNT) return;
      activeWorkersRef.current += 1;
      try {
        while (mountedRef.current && statusRef.current === "running") {
          const res = await fetch(`/api/campaigns/${campaignId}/step`, {
            method: "POST",
          });
          const data = (await res.json()) as ProgressSnapshot & {
            error?: string;
          };
          if (!mountedRef.current) break;
          if (!res.ok) {
            setError(data.error ?? "Processing batch failed");
            statusRef.current = "failed";
            break;
          }
          setSnapshot(data);
          statusRef.current = data.job.status;
          setError(data.job.errorMessage ?? null);
          if (data.job.status === "completed") {
            router.refresh();
            break;
          }
          if (data.job.status !== "running") break;
          if (data.busy) {
            await new Promise((r) => setTimeout(r, 800));
          }
        }
      } catch (err) {
        if (mountedRef.current) {
          setError(err instanceof Error ? err.message : "Network error");
        }
      } finally {
        activeWorkersRef.current = Math.max(0, activeWorkersRef.current - 1);
      }
    }

    function ensureWorkers() {
      if (statusRef.current !== "running") return;
      while (activeWorkersRef.current < WORKER_COUNT) {
        void runWorker();
      }
    }

    if (snapshot.job.status === "running") {
      ensureWorkers();
    }

    const pollId = setInterval(async () => {
      if (!mountedRef.current || statusRef.current === "completed") return;
      if (statusRef.current === "running") {
        ensureWorkers();
      }
      try {
        const res = await fetch(`/api/campaigns/${campaignId}/progress`, {
          cache: "no-store",
        });
        if (!res.ok || !mountedRef.current) return;
        const data = (await res.json()) as ProgressSnapshot;
        setSnapshot(data);
        statusRef.current = data.job.status;
        setError(data.job.errorMessage ?? null);
        if (data.job.status === "completed") {
          router.refresh();
        }
      } catch {
      }
    }, 1200);

    return () => {
      mountedRef.current = false;
      clearInterval(pollId);
    };
  }, [campaignId, router, snapshot.job.status]);

  async function handleStop() {
    setActionBusy(true);
    setError(null);
    try {
      const res = await fetch(`/api/campaigns/${campaignId}/stop`, {
        method: "POST",
      });
      const data = (await res.json()) as ProgressSnapshot & { error?: string };
      if (!res.ok) throw new Error(data.error ?? "Failed to stop job");
      setSnapshot(data);
      statusRef.current = data.job.status;
    } catch (err) {
      setError(err instanceof Error ? err.message : "Failed to stop job");
    } finally {
      setActionBusy(false);
    }
  }

  async function handleResume() {
    setActionBusy(true);
    setError(null);
    try {
      const res = await fetch(`/api/campaigns/${campaignId}/resume`, {
        method: "POST",
      });
      const data = (await res.json()) as ProgressSnapshot & { error?: string };
      if (!res.ok) throw new Error(data.error ?? "Failed to resume job");
      setSnapshot(data);
      statusRef.current = data.job.status;
    } catch (err) {
      setError(err instanceof Error ? err.message : "Failed to resume job");
    } finally {
      setActionBusy(false);
    }
  }

  const isRunning = snapshot.job.status === "running";
  const isStopped = snapshot.job.status === "stopped";
  const isFailed = snapshot.job.status === "failed";
  const canResume = isStopped || isFailed || Boolean(snapshot.interrupted);

  return (
    <div className="space-y-10">
      <div className="flex flex-col justify-between gap-4 border-b border-black/15 pb-6 sm:flex-row sm:items-end">
        <div>
          <Link
            href="/"
            className="text-[11px] uppercase tracking-[0.14em] text-black/55 hover:text-black"
          >
            &larr; Campaigns
          </Link>
          <h1 className="mt-2 text-3xl font-normal tracking-[-0.03em] text-black">
            {snapshot.campaign.name}
          </h1>
        </div>

        <div className="flex items-center gap-3">
          <span className="border border-black/25 px-3 py-1 text-[11px] uppercase tracking-[0.12em] text-black">
            {snapshot.job.status}
          </span>
          {isRunning && (
            <button
              type="button"
              onClick={handleStop}
              disabled={actionBusy}
              className="border border-black bg-white px-4 py-2 text-sm text-black transition-colors hover:bg-black hover:text-white disabled:opacity-40"
            >
              Stop
            </button>
          )}
          {canResume && (
            <button
              type="button"
              onClick={handleResume}
              disabled={actionBusy}
              className="bg-black px-5 py-2 text-sm font-medium text-white transition-opacity hover:opacity-85 disabled:opacity-40"
            >
              Resume
            </button>
          )}
        </div>
      </div>

      {snapshot.job.wasResumed && (
        <div className="border border-[#6a0f1f] bg-white px-4 py-3 text-sm text-[#6a0f1f]">
          Resumed after interruption from batch{" "}
          {snapshot.job.resumedFromBatch ?? snapshot.job.lastCompletedBatch}.
        </div>
      )}

      {error && (
        <div
          role="alert"
          className="border border-[#6a0f1f] bg-white px-4 py-3 text-sm text-[#6a0f1f]"
        >
          {error}
        </div>
      )}

      <section aria-label="Pipeline stages" className="border border-black/15 p-6">
        <div className="grid grid-cols-2 gap-4 sm:grid-cols-5">
          {STAGES.map((stage, idx) => {
            const done = idx < activeStageIndex;
            const current = idx === activeStageIndex;
            return (
              <div key={stage.key} className="flex flex-col gap-2">
                <div className="flex items-center gap-2">
                  <span
                    className={
                      done
                        ? "flex h-6 w-6 items-center justify-center bg-[#6a0f1f] text-xs text-white"
                        : current
                          ? "flex h-6 w-6 items-center justify-center border-2 border-black text-xs font-medium text-black"
                          : "flex h-6 w-6 items-center justify-center border border-black/25 text-xs text-black/45"
                    }
                  >
                    {done ? "✓" : idx + 1}
                  </span>
                  <span
                    className={
                      done
                        ? "text-xs font-medium text-[#6a0f1f]"
                        : current
                          ? "text-xs font-medium text-black"
                          : "text-xs text-black/45"
                    }
                  >
                    {stage.label}
                  </span>
                </div>
              </div>
            );
          })}
        </div>

        <div className="mt-8">
          <div className="mb-2 flex items-center justify-between text-xs">
            <span className="text-black/70">
              Stage: {snapshot.job.currentStage.replace("_", " ")} (batch{" "}
              {snapshot.job.lastCompletedBatch} of {snapshot.job.totalBatches})
            </span>
            <span className="font-medium text-black">{snapshot.percent}%</span>
          </div>
          <div className="h-2 w-full bg-black/10">
            <div
              className="h-2 bg-[#6a0f1f] transition-all duration-300"
              style={{ width: `${snapshot.percent}%` }}
            />
          </div>
        </div>
      </section>

      <section
        aria-label="Live processing counts"
        className="grid grid-cols-2 border border-black/15 sm:grid-cols-5"
      >
        <div className="border-b border-r border-black/15 p-5 sm:border-b-0">
          <p className="text-[11px] uppercase tracking-[0.14em] text-black/55">
            Leads imported
          </p>
          <p className="mt-2 text-2xl font-normal tracking-tight text-black">
            {snapshot.campaign.totalImported.toLocaleString()}
          </p>
        </div>
        <div className="border-b border-black/15 p-5 sm:border-b-0 sm:border-r">
          <p className="text-[11px] uppercase tracking-[0.14em] text-black/55">
            After cleaning
          </p>
          <p className="mt-2 text-2xl font-normal tracking-tight text-black">
            {snapshot.campaign.remainingAfterPreprocess.toLocaleString()}
          </p>
        </div>
        <div className="border-b border-r border-black/15 p-5 sm:border-b-0">
          <p className="text-[11px] uppercase tracking-[0.14em] text-black/55">
            Companies scored
          </p>
          <p className="mt-2 text-2xl font-normal tracking-tight text-black">
            {snapshot.campaign.companiesScored.toLocaleString()}
          </p>
        </div>
        <div className="border-b border-black/15 p-5 sm:border-b-0 sm:border-r">
          <p className="text-[11px] uppercase tracking-[0.14em] text-black/55">
            Titles scored
          </p>
          <p className="mt-2 text-2xl font-normal tracking-tight text-black">
            {snapshot.campaign.titlesScored.toLocaleString()}
          </p>
        </div>
        <div className="col-span-2 p-5 sm:col-span-1">
          <p className="text-[11px] uppercase tracking-[0.14em] text-black/55">
            Final qualified
          </p>
          <p className="mt-2 text-2xl font-normal tracking-tight text-[#6a0f1f]">
            {snapshot.campaign.finalQualifiedCount.toLocaleString()}
          </p>
        </div>
      </section>

      {snapshot.campaign.companyFitPrompt && (
        <div className="flex justify-end">
          <Link
            href={`/campaigns/${campaignId}/prompts`}
            className="border border-black/25 px-4 py-2 text-xs uppercase tracking-[0.12em] text-black hover:border-black"
          >
            View / edit prompts
          </Link>
        </div>
      )}
    </div>
  );
}
