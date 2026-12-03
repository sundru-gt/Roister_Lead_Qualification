import { NextResponse } from "next/server";
import { z } from "zod";
import {
  regenerateCampaignPrompts,
  updateCampaignPrompts,
} from "@/server/campaigns";

export const runtime = "nodejs";
export const maxDuration = 60;

const UpdatePromptsSchema = z.object({
  companyFitPrompt: z.string().trim().min(10),
  titleFitPrompt: z.string().trim().min(10),
});

export async function PATCH(
  req: Request,
  context: { params: Promise<{ id: string }> }
) {
  try {
    const { id } = await context.params;
    const body = (await req.json()) as unknown;
    const parsed = UpdatePromptsSchema.safeParse(body);
    if (!parsed.success) {
      return NextResponse.json(
        { error: "Both prompts must be at least 10 characters." },
        { status: 400 }
      );
    }

    const updated = await updateCampaignPrompts(id, parsed.data);
    return NextResponse.json({ campaign: updated });
  } catch (err) {
    const message =
      err instanceof Error ? err.message : "Failed to save prompts";
    const status = message.includes("not found") ? 404 : 500;
    return NextResponse.json({ error: message }, { status });
  }
}

export async function POST(
  _req: Request,
  context: { params: Promise<{ id: string }> }
) {
  try {
    const { id } = await context.params;
    const updated = await regenerateCampaignPrompts(id);
    return NextResponse.json({ campaign: updated });
  } catch (err) {
    const message =
      err instanceof Error ? err.message : "Failed to regenerate prompts";
    const status = message.includes("not found") ? 404 : 500;
    return NextResponse.json({ error: message }, { status });
  }
}
