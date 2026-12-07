import { Info, Receipt, ScanLine, UserCheck } from "lucide-react";
import type { ReactNode } from "react";

import { InlineText } from "@/components/inline-text";
import { QrCode } from "@/components/qr-code";
import type { Locale } from "@/i18n-config";
import { buildEpcQrPayload, donationAccount } from "@/lib/donation-account";
import { cn } from "@/lib/utils";

interface BankTransferCopy {
  heading: string;
  description: string;
  qr: { heading: string; description: string; alt: string; support: string };
  interim: { title: string; text: string };
  nameCheck: string;
  receipt: string;
}

interface BankTransferSectionProps {
  id: string;
  copy: BankTransferCopy;
  /** The bank details card (DonationAccountCard). */
  accountCard: ReactNode;
  lang: Locale;
  className?: string;
}

/** Amount left empty on purpose: donors choose it in their banking app. */
const girocodePayload = buildEpcQrPayload({
  name: donationAccount.holder,
  iban: donationAccount.iban,
  bic: donationAccount.bic,
  reference: donationAccount.reference,
});

const Note = ({ icon: Icon, children }: { icon: typeof Info; children: ReactNode }) => (
  <li className="flex items-start gap-3 border-b border-border py-4 first:pt-0 last:border-0 last:pb-0">
    <Icon className="mt-0.5 size-4 shrink-0 text-muted-foreground" aria-hidden />
    <div className="text-sm text-muted-foreground">{children}</div>
  </li>
);

/** Bank details + GiroCode side by side, with the transparency notes donors
    need before sending money (interim account, name check, receipts). */
const BankTransferSection = ({
  id,
  copy,
  accountCard,
  lang,
  className,
}: BankTransferSectionProps) => (
  <section id={id} className={cn("scroll-mt-24 py-16 md:py-24", className)}>
    <div className="container">
      <div className="mx-auto max-w-2xl text-center">
        <h2 className="font-heading text-title font-semibold text-balance">
          {copy.heading}
        </h2>
        <p className="mt-4 text-lead text-muted-foreground">
          {copy.description}
        </p>
      </div>

      <div className="mx-auto mt-10 grid max-w-4xl gap-6 md:grid-cols-[minmax(0,1fr)_18rem]">
        {accountCard}
        <div className="flex flex-col items-center rounded-2xl border border-border bg-card p-6 text-center md:p-8">
          <span className="rounded-lg bg-muted p-2.5 shadow-sm">
            <ScanLine className="size-5 text-muted-foreground" />
          </span>
          <h3 className="mt-3 font-heading text-lg font-medium text-balance">
            {copy.qr.heading}
          </h3>
          <QrCode
            value={girocodePayload}
            label={copy.qr.alt}
            className="mt-6 w-full max-w-52 rounded-xl"
          />
          <p className="mt-6 text-sm text-muted-foreground">
            {copy.qr.description}
          </p>
          <p className="mt-auto pt-4 text-sm text-muted-foreground">
            {copy.qr.support}
          </p>
        </div>
      </div>

      <ul className="mx-auto mt-6 max-w-4xl rounded-2xl border border-border bg-card p-6 md:p-8">
        <Note icon={Info}>
          <p className="font-medium text-foreground">{copy.interim.title}</p>
          <p className="mt-1">
            <InlineText text={copy.interim.text} lang={lang} />
          </p>
        </Note>
        <Note icon={UserCheck}>
          <p>{copy.nameCheck}</p>
        </Note>
        <Note icon={Receipt}>
          <p>
            <InlineText text={copy.receipt} lang={lang} />
          </p>
        </Note>
      </ul>
    </div>
  </section>
);

export { BankTransferSection };
