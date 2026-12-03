import { extractText } from "unpdf";

export async function extractPdfText(buffer: Uint8Array): Promise<string> {
  const result = await extractText(buffer, { mergePages: true });
  const text = (result.text ?? "").replace(/\s+\n/g, "\n").trim();
  if (!text) {
    throw new Error("Could not extract readable text from the ICP PDF.");
  }
  return text;
}
