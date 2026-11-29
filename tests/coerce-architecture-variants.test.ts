import { describe, expect, it } from "vitest";

import {
  createProviderDesignFromLlmSchema,
  preprocessProviderDesignResponse,
} from "@/src/schemas/coerce-architecture-variants";

describe("preprocessProviderDesignResponse", () => {
  it("resolves service aliases into catalogue ids", () => {
    const coerced = preprocessProviderDesignResponse(
      {
        variants: [
          {
            provider: "aws",
            name: "Balanced",
            strategy: "balanced",
            components: [
              {
                logicalComponentId: "web-frontend",
                service: "Amazon S3",
                purpose: "Product images",
              },
              {
                logicalComponentId: "api-backend",
                serviceId: "aws-ecs-fargate",
              },
            ],
          },
        ],
      },
      "aws",
    );

    const parsed = createProviderDesignFromLlmSchema("aws").safeParse(coerced);
    expect(parsed.success).toBe(true);
    if (!parsed.success) {
      return;
    }
    expect(parsed.data.variants[0]?.components.some((c) => c.serviceId === "aws-s3")).toBe(
      true,
    );
  });
});