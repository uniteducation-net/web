import { BookOpen, Languages, LaptopMinimal, ShieldCheck } from "lucide-react";

import { cn } from "@/lib/utils";

/** Icons in dictionary order (donatePage.impact.items). */
const ICONS = [LaptopMinimal, BookOpen, Languages, ShieldCheck] as const;

interface DonateImpactProps {
  heading: string;
  description: string;
  items: { title: string; description: string }[];
  className?: string;
}

/** "What your donation makes possible" — where the money goes. */
const DonateImpact = ({
  heading,
  description,
  items,
  className,
}: DonateImpactProps) => (
  <section className={cn("py-16 md:py-24", className)}>
    <div className="container">
      <div className="mx-auto max-w-2xl text-center">
        <h2 className="font-heading text-title font-semibold text-balance">
          {heading}
        </h2>
        <p className="mt-4 text-lead text-muted-foreground">{description}</p>
      </div>
      <ul className="mt-10 grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
        {items.map((item, index) => {
          const Icon = ICONS[index % ICONS.length];
          return (
            <li
              key={item.title}
              className="rounded-2xl border border-border bg-card p-6"
            >
              <span className="inline-flex rounded-lg bg-muted p-3 shadow-sm">
                <Icon className="size-6 text-muted-foreground" aria-hidden />
              </span>
              <h3 className="mt-6 font-heading text-lg font-medium">
                {item.title}
              </h3>
              <p className="mt-2 text-sm text-muted-foreground">
                {item.description}
              </p>
            </li>
          );
        })}
      </ul>
    </div>
  </section>
);

export { DonateImpact };
