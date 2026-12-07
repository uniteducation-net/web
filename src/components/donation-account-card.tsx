import { BankAccountDetails } from "@/components/bank-account-details";
import type { Locale } from "@/i18n-config";
import { donationAccount, formatIban } from "@/lib/donation-account";

interface DonationAccountLabels {
  heading: string;
  accountHolder: string;
  iban: string;
  bic: string;
  bankName: string;
  reference: string;
  copyLabel: string;
  copiedLabel: string;
  nonProfitStatus: string;
  nonProfitStatusTranslation: string;
}

interface DonationAccountCardProps {
  /** Localized labels (dict.bankAccount). */
  labels: DonationAccountLabels;
  lang: Locale;
  className?: string;
}

/** The donation bank account (src/lib/donation-account.ts) in the shared
    bank-details card — one place for the donate page and the FAQ. */
const DonationAccountCard = ({
  labels,
  lang,
  className,
}: DonationAccountCardProps) => (
  <BankAccountDetails
    heading={labels.heading}
    fields={[
      { label: labels.accountHolder, value: donationAccount.holder },
      {
        label: labels.iban,
        value: formatIban(donationAccount.iban),
        copyValue: donationAccount.iban,
      },
      { label: labels.bic, value: donationAccount.bic },
      { label: labels.bankName, value: donationAccount.bankName },
      { label: labels.reference, value: donationAccount.reference },
    ]}
    copyLabel={labels.copyLabel}
    copiedLabel={labels.copiedLabel}
    status={{
      text: labels.nonProfitStatus,
      translation: labels.nonProfitStatusTranslation,
      href: `/${lang}/updates/recognized-as-non-profit`,
    }}
    className={className}
  />
);

export { DonationAccountCard };
