import { NextResponse } from "next/server";
import { STEP_TIME_BUDGET_MS } from "@/lib/constants";
import { processNextBatch } from "@/server/pipeline";

export const runtime = "nodejs";
export const maxDuration = 60;

export async function POST(
  _req: Request,
  context: { params: Promise<{ id: string }> }
) {
  try {
    const { id } = await context.params;
    const deadline = Date.now() + STEP_TIME_BUDGET_MS;
    let snapshot = await processNextBatch(id);

    while (
      snapshot.job.status === "running" &&
      !snapshot.busy &&
      Date.now() < deadline
    ) {
      snapshot = await processNextBatch(id);
    }

    return NextResponse.json(snapshot);
  } catch (err) {
    const message =
      err instanceof Error ? err.message : "Batch processing failed";
    const status = message.includes("not found") ? 404 : 500;
    return NextResponse.json({ error: message }, { status });
  }
}
