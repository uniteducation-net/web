import { Compass, Handshake, Heart, Scale } from "lucide-react";

import { Badge } from "@/components/ui/badge";
import { cn } from "@/lib/utils";

/** Order matches dict.aboutValues.items. */
const ICONS = [Scale, Compass, Handshake];

interface AboutValuesProps {
  dict: {
    label: string;
    heading: string;
    description: string;
    items: { title: string; description: string }[];
  };
  className?: string;
}

const AboutValues = ({ dict, className }: AboutValuesProps) => {
  return (
    <section id="values" className={cn("py-32", className)}>
      <div className="container">
        <div className="flex flex-col gap-6 py-4 lg:py-8">
          <Badge
            variant="outline"
            className="w-fit gap-1 bg-card px-3 text-sm font-normal tracking-tight shadow-sm"
          >
            <Heart className="size-4" />
            <span>{dict.label}</span>
          </Badge>
          <h2 className="max-w-3xl font-heading text-title font-semibold">
            {dict.heading}
          </h2>
          <p className="text-muted-foreground">{dict.description}</p>
        </div>

        <div className="mt-10 grid gap-8 sm:grid-cols-2 md:mt-14 lg:grid-cols-3">
          {dict.items.map((item, index) => {
            const Icon = ICONS[index];
            return (
              <div className="flex gap-4" key={item.title}>
                <span className="mt-1 text-primary">
                  <Icon className="size-6 shrink-0 lg:size-7" />
                </span>
                <div>
                  <h3 className="text-lg font-medium tracking-tight lg:text-2xl">
                    {item.title}
                  </h3>
                  <p className="mt-2.5 text-sm text-muted-foreground">
                    {item.description}
                  </p>
                </div>
              </div>
            );
          })}
        </div>
      </div>
    </section>
  );
};

export { AboutValues };
