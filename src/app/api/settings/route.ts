import { NextResponse } from "next/server";
import { z } from "zod";
import { getSettings, updateSettings } from "@/server/settings";

export const runtime = "nodejs";

const SettingsSchema = z.object({
  llmModel: z.string().trim().min(1, "Model name is required"),
  batchSize: z.number().int().min(10).max(5000),
  personalEmailDomains: z
    .array(z.string().trim().min(3))
    .min(1, "At least one domain is required"),
});

export async function GET() {
  try {
    const data = await getSettings();
    return NextResponse.json(data);
  } catch (err) {
    const message =
      err instanceof Error ? err.message : "Failed to load settings";
    return NextResponse.json({ error: message }, { status: 500 });
  }
}

export async function PUT(req: Request) {
  try {
    const body = (await req.json()) as unknown;
    const parsed = SettingsSchema.safeParse(body);
    if (!parsed.success) {
      return NextResponse.json(
        { error: parsed.error.issues[0]?.message ?? "Invalid settings" },
        { status: 400 }
      );
    }

    const updated = await updateSettings(parsed.data);
    return NextResponse.json(updated);
  } catch (err) {
    const message =
      err instanceof Error ? err.message : "Failed to save settings";
    return NextResponse.json({ error: message }, { status: 500 });
  }
}
