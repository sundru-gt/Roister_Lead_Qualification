"use client";

import { useRef, useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";

interface DropZoneProps {
  label: string;
  helper: string;
  accept: string;
  file: File | null;
  onFileSelect: (file: File | null) => void;
}

function FileDropZone({
  label,
  helper,
  accept,
  file,
  onFileSelect,
}: DropZoneProps) {
  const inputRef = useRef<HTMLInputElement>(null);
  const [dragging, setDragging] = useState(false);

  const handleFiles = (files: FileList | null) => {
    const picked = files?.[0] ?? null;
    if (picked) onFileSelect(picked);
  };

  const isCompleted = file !== null;

  return (
    <div>
      <p className="mb-2 text-[11px] uppercase tracking-[0.14em] text-black/60">
        {label}
      </p>
      <div
        role="button"
        tabIndex={0}
        onClick={() => inputRef.current?.click()}
        onKeyDown={(e) => {
          if (e.key === "Enter" || e.key === " ") {
            e.preventDefault();
            inputRef.current?.click();
          }
        }}
        onDragOver={(e) => {
          e.preventDefault();
          setDragging(true);
        }}
        onDragLeave={() => setDragging(false)}
        onDrop={(e) => {
          e.preventDefault();
          setDragging(false);
          handleFiles(e.dataTransfer.files);
        }}
        className={
          isCompleted
            ? "cursor-pointer border border-[#6a0f1f] bg-white px-6 py-8 text-center transition-colors"
            : dragging
              ? "cursor-pointer border border-black bg-black/[0.02] px-6 py-8 text-center transition-colors"
              : "cursor-pointer border border-dashed border-black/30 bg-white px-6 py-8 text-center transition-colors hover:border-black"
        }
      >
        <input
          ref={inputRef}
          type="file"
          accept={accept}
          className="hidden"
          onChange={(e) => handleFiles(e.target.files)}
        />
        {isCompleted ? (
          <div className="space-y-1">
            <p className="text-[11px] uppercase tracking-[0.14em] text-[#6a0f1f]">
              File ready
            </p>
            <p className="text-sm font-medium text-[#6a0f1f]">{file.name}</p>
            <p className="text-xs text-black/55">
              {(file.size / 1024).toFixed(1)} KB — click to replace
            </p>
          </div>
        ) : (
          <div className="space-y-1">
            <p className="text-sm text-black">
              Drag and drop file here, or{" "}
              <span className="underline">choose file</span>
            </p>
            <p className="text-xs text-black/55">{helper}</p>
          </div>
        )}
      </div>
    </div>
  );
}

export function CreateCampaignForm() {
  const router = useRouter();
  const [name, setName] = useState("");
  const [csvFile, setCsvFile] = useState<File | null>(null);
  const [icpFile, setIcpFile] = useState<File | null>(null);
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const canStart =
    name.trim().length > 0 &&
    csvFile !== null &&
    icpFile !== null &&
    !submitting;

  async function handleSubmit(e: React.FormEvent) {
    e.preventDefault();
    if (!canStart || !csvFile || !icpFile) return;

    setSubmitting(true);
    setError(null);

    try {
      const formData = new FormData();
      formData.append("name", name.trim());
      formData.append("csv", csvFile);
      formData.append("icp", icpFile);

      const res = await fetch("/api/campaigns", {
        method: "POST",
        body: formData,
      });
      const payload = (await res.json()) as {
        campaignId?: string;
        error?: string;
      };

      if (!res.ok || !payload.campaignId) {
        throw new Error(payload.error ?? "Failed to create campaign");
      }

      router.push(`/campaigns/${payload.campaignId}`);
    } catch (err) {
      setError(
        err instanceof Error ? err.message : "Failed to create campaign"
      );
      setSubmitting(false);
    }
  }

  return (
    <form onSubmit={handleSubmit} className="mt-8 space-y-8">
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
          htmlFor="campaign-name"
          className="mb-2 block text-[11px] uppercase tracking-[0.14em] text-black/60"
        >
          Campaign name
        </label>
        <input
          id="campaign-name"
          type="text"
          value={name}
          onChange={(e) => setName(e.target.value)}
          placeholder="e.g. Roister ICP v5 — Outbound Q4"
          className="w-full border border-black/25 bg-white px-4 py-3 text-sm text-black placeholder:text-black/35 focus:border-black focus:outline-none"
        />
      </div>

      <FileDropZone
        label="Leads CSV"
        helper="CSV file with lead and company columns"
        accept=".csv,text/csv"
        file={csvFile}
        onFileSelect={setCsvFile}
      />

      <FileDropZone
        label="ICP PDF"
        helper="Ideal Customer Profile definition (PDF)"
        accept=".pdf,application/pdf"
        file={icpFile}
        onFileSelect={setIcpFile}
      />

      <div className="flex items-center justify-end gap-3 border-t border-black/15 pt-6">
        <Link
          href="/"
          className="border border-black/25 bg-white px-5 py-2.5 text-sm text-black transition-colors hover:border-black"
        >
          Cancel
        </Link>
        <button
          type="submit"
          disabled={!canStart}
          className="bg-black px-6 py-2.5 text-sm font-medium text-white transition-opacity hover:opacity-85 disabled:cursor-not-allowed disabled:opacity-30"
        >
          {submitting ? "Uploading..." : "Start"}
        </button>
      </div>
    </form>
  );
}
