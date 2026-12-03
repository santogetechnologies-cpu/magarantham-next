/** States and union territories, spelled the way delivery rates are matched. */
export const INDIA_STATES = [
  "Tamil Nadu", "Kerala", "Karnataka", "Andhra Pradesh", "Telangana", "Puducherry",
  "Andaman and Nicobar Islands", "Arunachal Pradesh", "Assam", "Bihar", "Chandigarh", "Chhattisgarh",
  "Dadra and Nagar Haveli and Daman and Diu", "Delhi", "Goa", "Gujarat", "Haryana", "Himachal Pradesh",
  "Jammu and Kashmir", "Jharkhand", "Ladakh", "Lakshadweep", "Madhya Pradesh", "Maharashtra", "Manipur",
  "Meghalaya", "Mizoram", "Nagaland", "Odisha", "Punjab", "Rajasthan", "Sikkim", "Tripura",
  "Uttar Pradesh", "Uttarakhand", "West Bengal",
] as const;

/** Match a hand-typed state ("tamilnadu", "TN") to the list; "" when unknown. */
export function matchState(value: string): string {
  const key = String(value || "").toLowerCase().replace(/[^a-z]/g, "");
  if (!key) return "";
  const alias: Record<string, string> = { tn: "Tamil Nadu", kl: "Kerala", ka: "Karnataka", ap: "Andhra Pradesh", ts: "Telangana", pondicherry: "Puducherry", orissa: "Odisha", newdelhi: "Delhi" };
  return alias[key] || INDIA_STATES.find((s) => s.toLowerCase().replace(/[^a-z]/g, "") === key) || "";
}
