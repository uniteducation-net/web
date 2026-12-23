import { NotFoundView } from "@/components/not-found-view";

/** Resources 404. The explorer is English-only, so the locale is pinned. */
export default function ResourcesNotFound() {
  return <NotFoundView homeHref="/resources/all" lang="en" />;
}
