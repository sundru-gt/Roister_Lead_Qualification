import { CreateCampaignForm } from "@/components/CreateCampaignForm";
import { SiteFooter } from "@/components/SiteFooter";
import { SiteHeader } from "@/components/SiteHeader";

export default function NewCampaignPage() {
  return (
    <div className="flex min-h-screen flex-col bg-white text-black">
      <SiteHeader active="campaigns" />

      <main className="mx-auto w-full max-w-2xl flex-1 px-4 py-12 sm:px-8">
        <div className="border-b border-black/15 pb-6">
          <p className="text-[11px] uppercase tracking-[0.14em] text-black/55">
            New campaign
          </p>
          <h1 className="mt-2 text-3xl font-normal tracking-[-0.03em] text-black">
            Upload leads &amp; ICP
          </h1>
        </div>

        <CreateCampaignForm />
      </main>

      <SiteFooter />
    </div>
  );
}
