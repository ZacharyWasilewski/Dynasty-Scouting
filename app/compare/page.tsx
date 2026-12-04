import type { Metadata } from "next";
import { getProspectById } from "@/lib/googleSheets";
import { playerShareDetails } from "@/lib/playerMetadata";
import { CompareClient } from "@/app/compare/CompareClient";

export async function generateMetadata({ searchParams }: { searchParams: { a?: string | string[]; b?: string | string[]; format?: string | string[] } }): Promise<Metadata> {
  const a = typeof searchParams.a === "string" ? searchParams.a : undefined;
  const b = typeof searchParams.b === "string" ? searchParams.b : undefined;
  const format = typeof searchParams.format === "string" ? searchParams.format : undefined;
  if (!a || !b) return { title: "Compare Prospects, Dynasty Database" };
  const [pa, pb] = await Promise.all([getProspectById(a).catch(() => null), getProspectById(b).catch(() => null)]);
  if (!pa || !pb) return { title: "Compare Prospects, Dynasty Database" };
  const da = playerShareDetails(pa, format);
  const db = playerShareDetails(pb, format);
  const title = `${pa.name} vs ${pb.name}, Dynasty Database`;
  const description = `${pa.name}: ${da.stageLabel} ${da.score}${da.tier ? ` (${da.tier})` : ""}. ${pb.name}: ${db.stageLabel} ${db.score}${db.tier ? ` (${db.tier})` : ""}. ${da.formatLabel}.`;
  const qs = new URLSearchParams({ a, b });
  if (format) qs.set("format", format);
  const images = [{ url: `https://dynastydatabase.com/compare/share-image?${qs}`, width: 1200, height: 630, alt: title }];
  return {
    title,
    description,
    openGraph: { type: "website", siteName: "Dynasty Database", title, description, images },
    twitter: { card: "summary_large_image", title, description, images },
  };
}

export default function ComparePage() {
  return <CompareClient />;
}
