import { MobileScannerClient } from "@/components/erp/mobile-scanner-client";

export default async function MobileScannerPage({
  searchParams,
}: {
  searchParams: Promise<{ token?: string; code?: string }>;
}) {
  const params = await searchParams;
  return (
    <MobileScannerClient
      initialToken={typeof params.token === "string" ? params.token : ""}
      initialCode={typeof params.code === "string" ? params.code : ""}
    />
  );
}
