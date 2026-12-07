/**
 * Single source of truth for the bank account donors transfer to — used by
 * the donate page, the FAQ and the GiroCode (EPC QR) on the donate page.
 *
 * Interim: this is the personal account of board member Josephine ("Fini")
 * Gercke, until UnitEd e.V.'s own association account is open. When it is,
 * swap the values here and drop the interim-account copy in both
 * dictionaries (donatePage.bankTransfer.interim and the FAQ's bank-details
 * answer).
 */
export const donationAccount = {
  /** Must match the bank's records exactly — EU banks run a name check
      (Verification of Payee) against the IBAN before every transfer. */
  holder: "Josephine Gercke",
  iban: "DE48120300001209109410",
  bic: "BYLADEM1001",
  bankName: "Deutsche Kreditbank (DKB)",
  reference: "Donation UnitEd",
} as const;

/** "DE48120300001209109410" → "DE48 1203 0000 1209 1094 10" (display only —
    copy buttons and the QR code use the unspaced value). */
export const formatIban = (iban: string) =>
  iban
    .replace(/\s+/g, "")
    .replace(/(.{4})/g, "$1 ")
    .trim();

interface EpcQrInput {
  name: string;
  iban: string;
  bic?: string;
  /** Euros; omit to let the donor type the amount in their banking app. */
  amount?: number;
  /** Unstructured remittance text (max 140 chars), e.g. "Donation UnitEd". */
  reference?: string;
}

/**
 * Payload for an EPC QR code ("GiroCode", EPC069-12 v002) — banking apps in
 * Germany, Austria, the Netherlands, Belgium, Finland and more read it to
 * pre-fill a SEPA credit transfer. Fields are LF-separated in fixed order:
 * service tag, version, charset (1 = UTF-8), SCT, BIC, name, IBAN, amount,
 * purpose, structured ref, unstructured ref. Trailing empty lines are dropped.
 * Render with error-correction level M.
 */
export function buildEpcQrPayload({
  name,
  iban,
  bic = "",
  amount,
  reference = "",
}: EpcQrInput): string {
  if (name.length > 70) throw new Error("EPC QR: name exceeds 70 characters");
  if (reference.length > 140) {
    throw new Error("EPC QR: reference exceeds 140 characters");
  }
  const lines = [
    "BCD",
    "002",
    "1",
    "SCT",
    bic,
    name,
    iban.replace(/\s+/g, "").toUpperCase(),
    amount === undefined ? "" : `EUR${amount.toFixed(2)}`,
    "", // purpose code
    "", // structured creditor reference (mutually exclusive with text)
    reference,
  ];
  while (lines.at(-1) === "") lines.pop();
  return lines.join("\n");
}
