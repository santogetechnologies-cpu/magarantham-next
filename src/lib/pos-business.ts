export const POS_BUSINESS_DEFAULTS = {
  businessName: "மகரந்தம் சில்க்ஸ்",
  ownerName: "",
  addressLines: [
    "NMC, No: 265 A-1, Ground Floor,",
    "Parvathipuram, KP Road,",
    "Nagercoil",
  ],
  phone: "+91 76049 36593",
  footerLines: ["Thank You for Shopping!", "Visit Again"] as const,
};

export type ResolvedPosBusiness = {
  businessName: string;
  ownerName: string;
  addressLines: string[];
  phone: string;
  gstin: string;
  paperMm: 58 | 80;
  taxBps: number;
};

export function resolvePosBusiness(raw?: Record<string, unknown> | null): ResolvedPosBusiness {
  const b = raw || {};
  const businessName = String(b.business_name || "").trim() || POS_BUSINESS_DEFAULTS.businessName;
  const rawOwner = String(b.owner_name || "").trim();
  const normalizedOwner = rawOwner.toLowerCase();
  const ownerName =
    rawOwner &&
    normalizedOwner !== "magarantham silks" &&
    normalizedOwner !== "letisha shajini" &&
    normalizedOwner !== "leelisha shajini"
      ? rawOwner
      : POS_BUSINESS_DEFAULTS.ownerName;

  const rawAddress = String(b.address || b.store_address || "").trim();
  const addressLines = rawAddress
    ? rawAddress
        .split(/\r?\n/)
        .map((l) => l.trim())
        .filter(Boolean)
    : [...POS_BUSINESS_DEFAULTS.addressLines];

  const phone = String(b.phone || b.support_phone || "").trim() || POS_BUSINESS_DEFAULTS.phone;
  const gstin = String(b.gstin || "").trim();
  const paperMm = Number(b.paper_mm) === 58 ? 58 : 80;
  const taxBps = Number(b.tax_bps || 0);

  return {
    businessName,
    ownerName,
    addressLines,
    phone,
    gstin,
    paperMm,
    taxBps,
  };
}
