import { ArrowRight } from "lucide-react";
import Link from "next/link";

import { cn } from "@/lib/utils";

export interface RecentUpdate {
  id: string;
  category: string;
  title: string;
  /** Pre-formatted, localized date string. */
  date: string;
  /** Pre-formatted, localized reading time, e.g. "7 min. read". */
  readTime: string;
  href: string;
}

interface RecentUpdatesProps {
  label: string;
  allLabel: string;
  /** Latest updates, passed in from the server — newest first. */
  posts: RecentUpdate[];
  className?: string;
}

/** A compact list of the latest updates. Sits between the Highlights carousel
 *  and the LatestUpdates grid with all of them. */
const RecentUpdates = ({
  label,
  allLabel,
  posts,
  className,
}: RecentUpdatesProps) => {
  return (
    <section className={cn("py-32", className)}>
      <div className="container mx-auto">
        <div className="mx-auto flex max-w-5xl flex-col gap-2">
          <div className="mb-6 flex items-center justify-between">
            <h2 className="text-sm font-medium tracking-widest text-muted-foreground uppercase">
              {label}
            </h2>
            <a
              href="#latest"
              className="group inline-flex items-center gap-1 text-xs font-medium text-muted-foreground hover:text-foreground"
            >
              {allLabel}
              <ArrowRight className="size-3.5 transition-transform group-hover:translate-x-0.5" />
            </a>
          </div>

          <ul className="flex flex-col divide-y divide-border">
            {posts.map((post) => (
              <li key={post.id}>
                <Link
                  href={post.href}
                  className="group flex items-start justify-between gap-4 py-4"
                >
                  <div className="flex flex-col gap-1">
                    <span className="text-xs font-medium tracking-wider text-muted-foreground uppercase">
                      {post.category}
                    </span>
                    <h3 className="text-sm font-medium text-balance transition-colors group-hover:text-link">
                      {post.title}
                    </h3>
                  </div>
                  <div className="flex shrink-0 flex-col items-end gap-1 pt-0.5">
                    <span className="text-xs text-muted-foreground tabular-nums">
                      {post.readTime}
                    </span>
                    <time className="text-xs text-muted-foreground tabular-nums">
                      {post.date}
                    </time>
                  </div>
                </Link>
              </li>
            ))}
          </ul>
        </div>
      </div>
    </section>
  );
};

export { RecentUpdates };
