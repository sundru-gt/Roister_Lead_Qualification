import { notFound } from "next/navigation";
import { ProcessingView } from "@/components/ProcessingView";
import { ResultsView } from "@/components/ResultsView";
import { SiteFooter } from "@/components/SiteFooter";
import { SiteHeader } from "@/components/SiteHeader";
import { getCampaignById } from "@/server/campaigns";
import { getCampaignProgress } from "@/server/pipeline";

export const dynamic = "force-dynamic";

export default async function CampaignDetailPage({
  params,
}: {
  params: Promise<{ id: string }>;
}) {
  const { id } = await params;
  const data = await getCampaignById(id);

  if (!data) {
    notFound();
  }

  const { campaign, job } = data;
  const isCompleted =
    campaign.status === "completed" || job?.status === "completed";

  const initialSnapshot =
    !isCompleted && job ? await getCampaignProgress(id) : null;

  return (
    <div className="flex min-h-screen flex-col bg-white text-black">
      <SiteHeader active="campaigns" />

      <main className="mx-auto w-full max-w-6xl flex-1 px-4 py-12 sm:px-8">
        {isCompleted || !initialSnapshot ? (
          <ResultsView campaign={campaign} job={job} />
        ) : (
          <ProcessingView initialSnapshot={initialSnapshot} />
        )}
      </main>

      <SiteFooter />
    </div>
  );
}
