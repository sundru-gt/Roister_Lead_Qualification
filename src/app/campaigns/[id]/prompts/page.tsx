import { notFound } from "next/navigation";
import { PromptsEditor } from "@/components/PromptsEditor";
import { SiteFooter } from "@/components/SiteFooter";
import { SiteHeader } from "@/components/SiteHeader";
import { getCampaignById } from "@/server/campaigns";

export const dynamic = "force-dynamic";

export default async function CampaignPromptsPage({
  params,
}: {
  params: Promise<{ id: string }>;
}) {
  const { id } = await params;
  const data = await getCampaignById(id);

  if (!data) {
    notFound();
  }

  return (
    <div className="flex min-h-screen flex-col bg-white text-black">
      <SiteHeader active="campaigns" />

      <main className="mx-auto w-full max-w-4xl flex-1 px-4 py-12 sm:px-8">
        <PromptsEditor
          campaignId={data.campaign.id}
          campaignName={data.campaign.name}
          initialCompanyPrompt={data.campaign.companyFitPrompt ?? ""}
          initialTitlePrompt={data.campaign.titleFitPrompt ?? ""}
        />
      </main>

      <SiteFooter />
    </div>
  );
}
