import type { Metadata } from "next";
import { notFound } from "next/navigation";

import { DonationAccountCard } from "@/components/donation-account-card";
import { Faq } from "@/components/faq";
import { hasLocale } from "@/i18n-config";
import { localeAlternates } from "@/lib/site";
import { getDictionary } from "../../dictionaries";
import { BankTransferSection } from "./_components/bank-transfer-section";
import { DonateHero } from "./_components/donate-hero";
import { DonateImpact } from "./_components/donate-impact";
import { DonateTrust } from "./_components/donate-trust";
import { OtherWaysToGive } from "./_components/other-ways-to-give";

const GOFUNDME_URL = "https://gofund.me/aaac22b69";

export async function generateMetadata({
  params,
}: PageProps<"/[lang]/get-involved/donate">): Promise<Metadata> {
  const { lang } = await params;
  const dict = await getDictionary(hasLocale(lang) ? lang : "en");
  return {
    title: dict.donatePage.metaTitle,
    description: dict.donatePage.metaDescription,
    alternates: localeAlternates(lang, "/get-involved/donate"),
  };
}

export default async function DonatePage({
  params,
}: PageProps<"/[lang]/get-involved/donate">) {
  const { lang } = await params;
  if (!hasLocale(lang)) notFound();

  const dict = await getDictionary(lang);
  const page = dict.donatePage;

  // The FAQ's donation questions, minus the bank-details one: the full
  // card already sits at the top of this page.
  const donatingFaq = dict.faq.categories.find(
    (category) => "id" in category && category.id === "donating",
  );

  return (
    <>
      <DonateHero
        heading={page.heading}
        description={page.description}
        primary={{ text: page.primaryText, url: "#bank-details" }}
        secondary={{ text: page.secondaryText, url: GOFUNDME_URL }}
        highlights={page.highlights}
        image={{ src: "/illustrations/make-it-rain.svg", alt: page.imageAlt }}
      />
      <BankTransferSection
        id="bank-details"
        copy={page.bankTransfer}
        lang={lang}
        accountCard={
          <DonationAccountCard
            labels={dict.bankAccount}
            lang={lang}
            className="max-w-none"
          />
        }
        className="pt-0 md:pt-4"
      />
      <DonateImpact
        heading={page.impact.heading}
        description={page.impact.description}
        items={page.impact.items}
      />
      <DonateTrust
        heading={page.trust.heading}
        items={page.trust.items}
        lang={lang}
      />
      <OtherWaysToGive
        heading={page.otherWays.heading}
        items={page.otherWays.items}
        gofundmeUrl={GOFUNDME_URL}
        lang={lang}
      />
      {donatingFaq && (
        <Faq
          dict={{
            heading: page.faqHeading,
            categories: [
              {
                ...donatingFaq,
                items: donatingFaq.items.filter(
                  (item) => !("showBankAccount" in item && item.showBankAccount),
                ),
              },
            ],
          }}
          lang={lang}
          className="py-16 md:py-24"
        />
      )}
    </>
  );
}
