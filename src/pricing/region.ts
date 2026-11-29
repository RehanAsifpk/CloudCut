import type { Provider } from "@/src/types";

/** AWS-style region ids, e.g. us-east-1 */
export function isAwsRegion(region: string): boolean {
  return /^[a-z]{2}-[a-z]+-\d+$/.test(region);
}

/** Azure-style region names, e.g. eastus, westeurope */
export function isAzureRegion(region: string): boolean {
  return !isAwsRegion(region);
}

export function pickRegionForProvider(
  provider: Provider,
  preferredRegions: string[],
): string {
  const matches = preferredRegions.filter((region) =>
    provider === "aws" ? isAwsRegion(region) : isAzureRegion(region),
  );
  if (matches.length > 0) {
    return matches[0]!;
  }
  return provider === "aws" ? "us-east-1" : "eastus";
}