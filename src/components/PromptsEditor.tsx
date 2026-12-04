"use client";

import { useState } from "react";
import Link from "next/link";

interface PromptsEditorProps {
  campaignId: string;
  campaignName: string;
  initialCompanyPrompt: string;
  initialTitlePrompt: string;
}

export function PromptsEditor({
  campaignId,
  campaignName,
  initialCompanyPrompt,
  initialTitlePrompt,
}: PromptsEditorProps) {
  const [companyFitPrompt, setCompanyFitPrompt] = useState(
    initialCompanyPrompt
  );
  const [titleFitPrompt, setTitleFitPrompt] = useState(initialTitlePrompt);
  const [saving, setSaving] = useState(false);
  const [regenerating, setRegenerating] = useState(false);
  const [notice, setNotice] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);

  async function handleSave(e: React.FormEvent) {
    e.preventDefault();
    setSaving(true);
    setNotice(null);
    setError(null);
    try {
      const res = await fetch(`/api/campaigns/${campaignId}/prompts`, {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ companyFitPrompt, titleFitPrompt }),
      });
      const json = (await res.json()) as { error?: string };
      if (!res.ok) throw new Error(json.error ?? "Failed to save prompts");
      setNotice("Prompts saved.");
    } catch (err) {
      setError(err instanceof Error ? err.message : "Failed to save prompts");
    } finally {
      setSaving(false);
    }
  }

  async function handleRegenerate() {
    setRegenerating(true);
    setNotice(null);
    setError(null);
    try {
      const res = await fetch(`/api/campaigns/${campaignId}/prompts`, {
        method: "POST",
      });
      const json = (await res.json()) as {
        campaign?: {
          companyFitPrompt: string | null;
          titleFitPrompt: string | null;
        };
        error?: string;
      };
      if (!res.ok || !json.campaign) {
        throw new Error(json.error ?? "Failed to regenerate prompts");
      }
      setCompanyFitPrompt(json.campaign.companyFitPrompt ?? "");
      setTitleFitPrompt(json.campaign.titleFitPrompt ?? "");
      setNotice("Prompts regenerated from ICP.");
    } catch (err) {
      setError(
        err instanceof Error ? err.message : "Failed to regenerate prompts"
      );
    } finally {
      setRegenerating(false);
    }
  }

  return (
    <form onSubmit={handleSave} className="space-y-8">
      <div className="flex flex-col justify-between gap-4 border-b border-black/15 pb-6 sm:flex-row sm:items-end">
        <div>
          <Link
            href={`/campaigns/${campaignId}`}
            className="text-[11px] uppercase tracking-[0.14em] text-black/55 hover:text-black"
          >
            &larr; Back to campaign
          </Link>
          <h1 className="mt-2 text-3xl font-normal tracking-[-0.03em] text-black">
            {campaignName}
          </h1>
          <p className="mt-1 text-xs text-black/55">
            Generated ICP evaluation instructions
          </p>
        </div>

        <div className="flex items-center gap-3">
          <button
            type="button"
            onClick={handleRegenerate}
            disabled={regenerating || saving}
            className="border border-black/25 bg-white px-4 py-2 text-sm text-black transition-colors hover:border-black disabled:opacity-40"
          >
            {regenerating ? "Regenerating..." : "Regenerate"}
          </button>
          <button
            type="submit"
            disabled={saving || regenerating}
            className="bg-black px-5 py-2 text-sm font-medium text-white transition-opacity hover:opacity-85 disabled:opacity-40"
          >
            {saving ? "Saving..." : "Save"}
          </button>
        </div>
      </div>

      {notice && (
        <div className="border border-[#6a0f1f] bg-white px-4 py-3 text-sm text-[#6a0f1f]">
          {notice}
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

      <div>
        <label
          htmlFor="company-fit-prompt"
          className="mb-2 block text-[11px] uppercase tracking-[0.14em] text-black/60"
        >
          Company-fit prompt
        </label>
        <textarea
          id="company-fit-prompt"
          rows={8}
          value={companyFitPrompt}
          onChange={(e) => setCompanyFitPrompt(e.target.value)}
          className="w-full border border-black/25 bg-white p-4 text-sm leading-relaxed text-black focus:border-black focus:outline-none"
        />
      </div>

      <div>
        <label
          htmlFor="title-fit-prompt"
          className="mb-2 block text-[11px] uppercase tracking-[0.14em] text-black/60"
        >
          Title-fit prompt
        </label>
        <textarea
          id="title-fit-prompt"
          rows={8}
          value={titleFitPrompt}
          onChange={(e) => setTitleFitPrompt(e.target.value)}
          className="w-full border border-black/25 bg-white p-4 text-sm leading-relaxed text-black focus:border-black focus:outline-none"
        />
      </div>
    </form>
  );
}
