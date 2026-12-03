import { Readable } from "node:stream";
import type { ReadableStream as NodeWebReadableStream } from "node:stream/web";
import { NextResponse } from "next/server";
import {
  MAX_CSV_UPLOAD_BYTES,
  MAX_PDF_UPLOAD_BYTES,
} from "@/lib/constants";
import { extractPdfText } from "@/lib/pdf";
import { listCampaigns } from "@/server/campaigns";
import { createCampaignFromUpload } from "@/server/pipeline";

export const runtime = "nodejs";
export const maxDuration = 60;

export async function GET() {
  try {
    const data = await listCampaigns();
    return NextResponse.json(data);
  } catch (err) {
    const message =
      err instanceof Error ? err.message : "Failed to load campaigns";
    return NextResponse.json({ error: message }, { status: 500 });
  }
}

export async function POST(req: Request) {
  try {
    const formData = await req.formData();
    const nameEntry = formData.get("name");
    const csvEntry = formData.get("csv");
    const icpEntry = formData.get("icp");

    const name = typeof nameEntry === "string" ? nameEntry.trim() : "";
    if (!name) {
      return NextResponse.json(
        { error: "Campaign name is required." },
        { status: 400 }
      );
    }

    if (!(csvEntry instanceof File) || csvEntry.size === 0) {
      return NextResponse.json(
        { error: "A leads CSV file is required." },
        { status: 400 }
      );
    }
    if (!csvEntry.name.toLowerCase().endsWith(".csv")) {
      return NextResponse.json(
        { error: "Leads file must be a .csv file." },
        { status: 400 }
      );
    }
    if (csvEntry.size > MAX_CSV_UPLOAD_BYTES) {
      return NextResponse.json(
        { error: "Leads CSV exceeds the 48 MB size limit." },
        { status: 413 }
      );
    }

    if (!(icpEntry instanceof File) || icpEntry.size === 0) {
      return NextResponse.json(
        { error: "An ICP PDF file is required." },
        { status: 400 }
      );
    }
    if (!icpEntry.name.toLowerCase().endsWith(".pdf")) {
      return NextResponse.json(
        { error: "ICP file must be a .pdf file." },
        { status: 400 }
      );
    }
    if (icpEntry.size > MAX_PDF_UPLOAD_BYTES) {
      return NextResponse.json(
        { error: "ICP PDF exceeds the 10 MB size limit." },
        { status: 413 }
      );
    }

    const icpBuffer = new Uint8Array(await icpEntry.arrayBuffer());
    const icpText = await extractPdfText(icpBuffer);
    const csvStream = Readable.fromWeb(
      csvEntry.stream() as unknown as NodeWebReadableStream<Uint8Array>
    );

    const { campaignId } = await createCampaignFromUpload({
      name,
      csvFilename: csvEntry.name,
      csvStream,
      icpFilename: icpEntry.name,
      icpText,
    });

    return NextResponse.json({ campaignId }, { status: 201 });
  } catch (err) {
    const message =
      err instanceof Error ? err.message : "Failed to create campaign";
    return NextResponse.json({ error: message }, { status: 400 });
  }
}
