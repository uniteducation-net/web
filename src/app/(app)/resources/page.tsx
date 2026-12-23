import type { Metadata } from "next";

import { siteUrl } from "@/lib/site";

import { ResourcesLanding } from "./_components/resources-landing";

// No `title` here: the layout's title.template only applies to child
// segments, so this page inherits the layout default ("Resources — UnitEd").
export const metadata: Metadata = {
  description:
    "Personalized advice for new teachers, the open UnitEd resource graph, and a blank template to start from.",
  alternates: { canonical: `${siteUrl}/resources` },
};

export default function ResourcesPage() {
  return <ResourcesLanding />;
}
