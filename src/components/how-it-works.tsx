"use client";

import {
  BookOpen,
  ChevronRight,
  GraduationCap,
  HeartHandshake,
  Rocket,
} from "lucide-react";
import { IllustrationImage } from "@/components/illustration-image";
import {
  Accordion,
  AccordionContent,
  AccordionItem,
  AccordionTrigger,
} from "@/components/ui/accordion";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { cn } from "@/lib/utils";

/** Order matches dict.howItWorks.steps. */
const VISUALS = [
  { Icon: GraduationCap, image: "/illustrations/educator.svg" },
  { Icon: BookOpen, image: "/illustrations/team-collaboration.svg" },
  { Icon: Rocket, image: "/illustrations/deploy-globally.svg" },
  { Icon: HeartHandshake, image: "/illustrations/showing-support.svg" },
];

interface HowItWorksDict {
  heading: string;
  steps: {
    title: string;
    excerpt: string;
    description: string;
    imageAlt: string;
  }[];
}

interface HowItWorksProps {
  className?: string;
  dict: HowItWorksDict;
}

const HowItWorks = ({ className, dict }: HowItWorksProps) => {
  const steps = dict.steps.map((step, i) => ({ id: i + 1, ...VISUALS[i], ...step }));
  return (
    <section className={cn("py-32", className)}>
      <div className="container">
        <h2 className="mb-10 text-center font-heading text-title font-semibold">
          {dict.heading}
        </h2>
        <Accordion
          type="single"
          collapsible
          defaultValue="1"
          className="overflow-hidden rounded-xl border lg:hidden"
        >
          {steps.map((step, index) => (
            <AccordionItem
              key={step.id}
              value={step.id.toString()}
              className={cn(
                "border-0 bg-muted/50 px-6 py-4 data-[state=open]:bg-background",
                index !== steps.length - 1 && "border-b",
              )}
            >
              <AccordionTrigger className="items-start text-left hover:no-underline">
                <div className="flex flex-col gap-2">
                  <div className="flex items-center gap-1.5">
                    <step.Icon className="h-auto w-5" />
                    <span className="text-base font-semibold">
                      {step.title}
                    </span>
                  </div>
                  <p className="text-sm text-muted-foreground">
                    {step.excerpt}
                  </p>
                </div>
              </AccordionTrigger>
              <AccordionContent className="!h-auto pt-4 [&>div]:!h-auto">
                <div className="flex flex-col gap-5 rounded-xl border bg-muted/50 p-5">
                  <div>
                    <h3 className="mb-2 font-medium">{step.title}</h3>
                    <p className="text-sm text-muted-foreground">
                      {step.description}
                    </p>
                  </div>
                  <IllustrationImage
                    src={step.image}
                    alt={step.imageAlt}
                    className="aspect-video max-h-[450px] w-full rounded-xl border"
                  />
                </div>
              </AccordionContent>
            </AccordionItem>
          ))}
        </Accordion>
        <Tabs
          defaultValue="1"
          className="hidden grid-cols-3 overflow-hidden rounded-xl border lg:grid"
        >
          <TabsList
            variant="line"
            className="!h-auto !w-full flex-col !gap-0 !rounded-none !border-r !border-border !bg-muted/50 !p-0"
          >
            {steps.map((step, index) => (
              <TabsTrigger
                key={step.id}
                value={step.id.toString()}
                className={cn(
                  "group relative !h-auto !w-full !flex-col !items-start !justify-start gap-2.5 !rounded-none !border-0 !bg-muted/50 !px-6 !py-6 !whitespace-normal !text-foreground !shadow-none !ring-0 transition-colors duration-300 after:!hidden after:!bg-transparent after:!opacity-0 data-[state=active]:!border-0 data-[state=active]:!bg-background data-[state=active]:!shadow-none data-[state=active]:!ring-0 data-[state=active]:after:!hidden data-[state=active]:after:!bg-transparent data-[state=active]:after:!opacity-0",
                  index !== steps.length - 1 &&
                    "!border-b-[1px] !border-b-border data-[state=active]:!border-b-[1px] data-[state=active]:!border-b-border",
                )}
              >
                <span className="absolute top-0 bottom-0 left-0 h-full w-[3px] bg-primary transition-opacity duration-300 group-data-[state=inactive]:opacity-0"></span>
                <div className="flex w-full items-center justify-between gap-2">
                  <div className="flex items-center gap-1.5">
                    <step.Icon className="h-auto w-5" />
                    <span className="text-left text-base font-semibold">
                      {step.title}
                    </span>
                  </div>
                  <ChevronRight className="h-auto w-4 shrink-0" />
                </div>
                <p className="w-full text-left text-sm text-muted-foreground">
                  {step.excerpt}
                </p>
              </TabsTrigger>
            ))}
          </TabsList>
          {steps.map((step) => (
            <TabsContent
              value={step.id.toString()}
              key={step.id}
              className="col-span-2 flex flex-col gap-7 bg-background p-10 data-[state=inactive]:hidden"
            >
              <div>
                <h3 className="mb-2 text-heading font-medium">{step.title}</h3>
                <p className="text-muted-foreground">{step.description}</p>
              </div>
              <IllustrationImage
                src={step.image}
                alt={step.imageAlt}
                className="aspect-video max-h-[450px] w-full rounded-xl"
              />
            </TabsContent>
          ))}
        </Tabs>
      </div>
    </section>
  );
};

export { HowItWorks };
