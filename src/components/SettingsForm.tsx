"use client";

import { useState } from "react";
import type { AppSettings } from "@/server/settings";

export function SettingsForm({
  initialSettings,
}: {
  initialSettings: AppSettings;
}) {
  const [llmModel, setLlmModel] = useState(initialSettings.llmModel);
  const [batchSize, setBatchSize] = useState(String(initialSettings.batchSize));
  const [domainsText, setDomainsText] = useState(
    initialSettings.personalEmailDomains.join("\n")
  );
  const [saving, setSaving] = useState(false);
  const [notice, setNotice] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);

  async function handleSubmit(e: React.FormEvent) {
    e.preventDefault();
    setSaving(true);
    setNotice(null);
    setError(null);

    try {
      const parsedBatch = Number.parseInt(batchSize, 10);
      const domains = domainsText
        .split(/[\n,]+/)
        .map((d) => d.trim().toLowerCase())
        .filter(Boolean);

      const res = await fetch("/api/settings", {
        method: "PUT",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          llmModel,
          batchSize: parsedBatch,
          personalEmailDomains: domains,
        }),
      });
      const json = (await res.json()) as AppSettings & { error?: string };
      if (!res.ok) throw new Error(json.error ?? "Failed to save settings");

      setLlmModel(json.llmModel);
      setBatchSize(String(json.batchSize));
      setDomainsText(json.personalEmailDomains.join("\n"));
      setNotice("Settings saved.");
    } catch (err) {
      setError(err instanceof Error ? err.message : "Failed to save settings");
    } finally {
      setSaving(false);
    }
  }

  return (
    <form onSubmit={handleSubmit} className="mt-8 space-y-8">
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
          htmlFor="llm-model"
          className="mb-2 block text-[11px] uppercase tracking-[0.14em] text-black/60"
        >
          LLM model
        </label>
        <input
          id="llm-model"
          type="text"
          value={llmModel}
          onChange={(e) => setLlmModel(e.target.value)}
          className="w-full border border-black/25 bg-white px-4 py-3 text-sm text-black focus:border-black focus:outline-none"
        />
      </div>

      <div>
        <label
          htmlFor="batch-size"
          className="mb-2 block text-[11px] uppercase tracking-[0.14em] text-black/60"
        >
          Batch size (rows per committed checkpoint)
        </label>
        <input
          id="batch-size"
          type="number"
          min={10}
          max={5000}
          value={batchSize}
          onChange={(e) => setBatchSize(e.target.value)}
          className="w-full border border-black/25 bg-white px-4 py-3 text-sm text-black focus:border-black focus:outline-none"
        />
      </div>

      <div>
        <label
          htmlFor="personal-domains"
          className="mb-2 block text-[11px] uppercase tracking-[0.14em] text-black/60"
        >
          Personal email domains (one per line)
        </label>
        <textarea
          id="personal-domains"
          rows={10}
          value={domainsText}
          onChange={(e) => setDomainsText(e.target.value)}
          className="w-full border border-black/25 bg-white p-4 font-mono text-xs leading-relaxed text-black focus:border-black focus:outline-none"
        />
      </div>

      <div className="flex justify-end border-t border-black/15 pt-6">
        <button
          type="submit"
          disabled={saving}
          className="bg-black px-6 py-2.5 text-sm font-medium text-white transition-opacity hover:opacity-85 disabled:opacity-40"
        >
          {saving ? "Saving..." : "Save settings"}
        </button>
      </div>
    </form>
  );
}
