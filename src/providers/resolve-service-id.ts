import { getCatalogueForProvider, idleMonthlyFloorUsd } from "./load-catalogue";

import type { ArchitectureVariant, Provider } from "@/src/types";

/** Product-name aliases only; matched as whole words so "email verification" never resolves to an email service. */
const AWS_ALIASES: Record<string, string> = {
  s3: "aws-s3",
  "simple storage service": "aws-s3",
  glacier: "aws-s3-glacier-deep-archive",
  rds: "aws-rds-postgres",
  "rds postgres": "aws-rds-postgres",
  "rds postgresql": "aws-rds-postgres",
  "rds mysql": "aws-rds-mysql",
  aurora: "aws-aurora-serverless-v2",
  dynamodb: "aws-dynamodb",
  documentdb: "aws-documentdb",
  lambda: "aws-lambda",
  fargate: "aws-ecs-fargate",
  ecs: "aws-ecs-fargate",
  "app runner": "aws-app-runner",
  apprunner: "aws-app-runner",
  ec2: "aws-ec2",
  eks: "aws-eks",
  "aws batch": "aws-batch",
  amplify: "aws-amplify-hosting",
  "api gateway": "aws-api-gateway-http",
  "http api": "aws-api-gateway-http",
  "rest api": "aws-api-gateway-rest",
  apigateway: "aws-api-gateway-http",
  "websocket api": "aws-api-gateway-websocket",
  appsync: "aws-appsync",
  cognito: "aws-cognito",
  cloudfront: "aws-cloudfront",
  alb: "aws-alb",
  "application load balancer": "aws-alb",
  "route 53": "aws-route53",
  route53: "aws-route53",
  waf: "aws-waf",
  "nat gateway": "aws-nat-gateway",
  sqs: "aws-sqs",
  sns: "aws-sns",
  eventbridge: "aws-eventbridge",
  "eventbridge scheduler": "aws-eventbridge-scheduler",
  "step functions": "aws-step-functions",
  kinesis: "aws-kinesis-data-streams",
  firehose: "aws-kinesis-firehose",
  msk: "aws-msk",
  kafka: "aws-msk",
  ses: "aws-ses",
  "simple email service": "aws-ses",
  elasticache: "aws-elasticache-redis",
  opensearch: "aws-opensearch",
  redshift: "aws-redshift-serverless",
  efs: "aws-efs",
  ecr: "aws-ecr",
  glue: "aws-glue",
  athena: "aws-athena",
  emr: "aws-emr-serverless",
  bedrock: "aws-bedrock",
  sagemaker: "aws-sagemaker",
  textract: "aws-textract",
  rekognition: "aws-rekognition",
  comprehend: "aws-comprehend",
  transcribe: "aws-transcribe",
  "secrets manager": "aws-secrets-manager",
  kms: "aws-kms",
  cloudwatch: "aws-cloudwatch",
  "x ray": "aws-xray",
  xray: "aws-xray",
  "iot core": "aws-iot-core",
};

const AZURE_ALIASES: Record<string, string> = {
  "app service": "azure-app-service",
  "web app": "azure-app-service",
  "azure functions": "azure-functions",
  "function app": "azure-functions",
  "durable functions": "azure-durable-functions",
  "container apps": "azure-container-apps",
  aks: "azure-aks",
  "kubernetes service": "azure-aks",
  "virtual machine": "azure-vm",
  "azure batch": "azure-batch",
  "static web app": "azure-static-web-apps",
  "static web apps": "azure-static-web-apps",
  "api management": "azure-api-management",
  apim: "azure-api-management",
  "front door": "azure-front-door",
  "application gateway": "azure-application-gateway",
  "azure dns": "azure-dns",
  "nat gateway": "azure-nat-gateway",
  signalr: "azure-signalr",
  "web pubsub": "azure-signalr",
  "service bus": "azure-service-bus",
  "queue storage": "azure-storage-queues",
  "storage queue": "azure-storage-queues",
  "storage queues": "azure-storage-queues",
  "event grid": "azure-event-grid",
  "event hubs": "azure-event-hubs",
  "event hub": "azure-event-hubs",
  "logic apps": "azure-logic-apps",
  "logic app": "azure-logic-apps",
  "data factory": "azure-data-factory",
  "sql database": "azure-sql-database",
  "azure sql": "azure-sql-database",
  "postgresql flexible": "azure-postgresql-flex",
  "database for postgresql": "azure-postgresql-flex",
  "azure postgresql": "azure-postgresql-flex",
  "database for mysql": "azure-mysql-flex",
  "cosmos db": "azure-cosmos-db",
  cosmos: "azure-cosmos-db",
  "cache for redis": "azure-redis-cache",
  "azure redis": "azure-redis-cache",
  "ai search": "azure-ai-search",
  "cognitive search": "azure-ai-search",
  synapse: "azure-synapse-serverless",
  databricks: "azure-databricks",
  "stream analytics": "azure-stream-analytics",
  "blob storage": "azure-blob-storage",
  "azure blob": "azure-blob-storage",
  "archive tier": "azure-blob-archive",
  "azure files": "azure-files",
  "container registry": "azure-container-registry",
  "azure openai": "azure-openai",
  "document intelligence": "azure-document-intelligence",
  "form recognizer": "azure-document-intelligence",
  "ai vision": "azure-ai-vision",
  "computer vision": "azure-ai-vision",
  "ai language": "azure-ai-language",
  "ai speech": "azure-ai-speech",
  "machine learning": "azure-machine-learning",
  b2c: "azure-ad-b2c",
  "external id": "azure-ad-b2c",
  "entra external": "azure-ad-b2c",
  "key vault": "azure-key-vault",
  "communication services": "azure-communication-email",
  "communication email": "azure-communication-email",
  "notification hubs": "azure-notification-hubs",
  "azure monitor": "azure-monitor",
  "application insights": "azure-monitor",
  "log analytics": "azure-monitor",
  "iot hub": "azure-iot-hub",
};

/** Capability needed when only a logical category is known. */
const CATEGORY_CAPABILITY: Record<string, string[]> = {
  frontend: ["static-site"],
  compute: ["http-api"],
  database: ["relational-db"],
  storage: ["object-storage"],
  network: ["cdn"],
  messaging: ["queue"],
  identity: ["user-auth"],
  observability: ["logging"],
  external: ["async-worker"],
};

/** Keyword → capability inference for logical component names/responsibilities. */
const TEXT_CAPABILITIES: Array<[RegExp, string]> = [
  [/\b(frontend|web ui|spa|static site|website|dashboard ui|portal)\b/, "static-site"],
  [/\b(api|backend|endpoint|rest|graphql|http)\b/, "http-api"],
  [/\b(worker|background|job|processing|processor|enrich\w*|pipeline step)\b/, "async-worker"],
  [/\b(schedul\w*|cron|nightly|daily run|timer)\b/, "scheduler"],
  [/\b(queue|buffer|backlog)\b/, "queue"],
  [/\b(event bus|pub ?sub|fan[- ]out|event routing)\b/, "event-bus"],
  [/\b(workflow|orchestrat\w*|saga|state machine)\b/, "workflow"],
  [/\b(relational|sql|postgres\w*|mysql|transaction\w*|orders?|ledger)\b/, "relational-db"],
  [/\b(nosql|key[- ]value|document store|session store)\b/, "key-value"],
  [/\b(cache|caching)\b/, "cache"],
  [/\b(file|files|upload\w*|object storage|blob|bucket|artifact\w*|media|images?)\b/, "object-storage"],
  [/\b(auth\w*|login|sign[- ]?in|identity|user management)\b/, "user-auth"],
  [/\b(email|e-mail|outreach|newsletter)\b/, "transactional-email"],
  [/\b(push notification|mobile push)\b/, "mobile-push"],
  [/\b(search)\b/, "full-text-search"],
  [/\b(stream\w*|telemetry|clickstream|real[- ]time ingest\w*)\b/, "stream-ingestion"],
  [/\b(etl|transform\w*|spark)\b/, "etl"],
  [/\b(warehouse|analytics|reporting|bi)\b/, "sql-on-files"],
  [/\b(llm|genai|generative|summari\w*|chatbot|gpt)\b/, "llm"],
  [/\b(ocr|document extraction|invoice\w*|receipt\w*)\b/, "ocr"],
  [/\b(monitor\w*|logging|logs|observab\w*|alert\w*)\b/, "logging"],
  [/\b(secret\w*|credential\w*|api keys?)\b/, "secrets"],
  [/\b(cdn|edge cache)\b/, "cdn"],
  [/\b(websocket|real[- ]time updates?|live updates?)\b/, "websocket"],
];

function normalizeToken(value: string): string {
  return value.toLowerCase().replace(/[^a-z0-9]+/g, " ").trim();
}

function containsWords(token: string, phrase: string): boolean {
  return ` ${token} `.includes(` ${phrase} `);
}

export function capabilityNeedsFromText(text: string, category?: string): string[] {
  const t = normalizeToken(text);
  const needs = TEXT_CAPABILITIES.filter(([re]) => re.test(t)).map(([, cap]) => cap);
  if (needs.length === 0 && category && CATEGORY_CAPABILITY[category]) {
    return CATEGORY_CAPABILITY[category]!;
  }
  return [...new Set(needs)];
}

/**
 * Picks the catalogue service covering the most needed capabilities; ties broken by strategy
 * (cost-conscious favours pay-per-use/low idle floor, scalability favours always-ready compute).
 */
export function resolveByCapabilities(
  provider: Provider,
  needs: string[],
  strategy: ArchitectureVariant["strategy"] = "balanced",
): string | null {
  if (needs.length === 0) {
    return null;
  }
  let best: { id: string; score: number } | null = null;
  for (const svc of getCatalogueForProvider(provider)) {
    const overlap = needs.filter((n) => svc.capabilities.includes(n)).length;
    if (overlap === 0) {
      continue;
    }
    const floor = idleMonthlyFloorUsd(provider, svc.id) ?? 0;
    let bonus = 0;
    if (strategy === "cost-conscious" || strategy === "serverless") {
      bonus += svc.costModel === "pay-per-use" ? 3 : svc.costModel === "fixed-monthly" ? 1 : 0;
      bonus -= floor / 20;
    } else if (strategy === "scalability-focused") {
      bonus += svc.capabilities.includes("containers") || svc.costModel === "always-on-or-scaled" ? 3 : 0;
      bonus += svc.capabilities.includes("long-running") ? 1 : 0;
      bonus -= floor / 200;
    } else {
      bonus += svc.opsEffort === "low" ? 2 : 0;
      bonus += svc.costModel === "pay-per-use" ? 1 : 0;
      bonus -= floor / 50;
    }
    bonus -= svc.opsEffort === "high" ? 2 : 0;
    const score = overlap * 10 + bonus;
    if (!best || score > best.score) {
      best = { id: svc.id, score };
    }
  }
  return best?.id ?? null;
}

export function resolveServiceId(
  provider: Provider,
  hints: string[],
  categoryHint?: string,
): string | null {
  const catalogue = getCatalogueForProvider(provider);
  const aliases = provider === "aws" ? AWS_ALIASES : AZURE_ALIASES;
  const aliasesLongestFirst = Object.entries(aliases).sort((a, b) => b[0].length - a[0].length);

  for (const hint of hints) {
    const token = normalizeToken(hint);
    if (!token) {
      continue;
    }

    const exact = catalogue.find((s) => s.id === hint.trim().toLowerCase() || normalizeToken(s.id) === token);
    if (exact) {
      return exact.id;
    }

    for (const [alias, id] of aliasesLongestFirst) {
      if (containsWords(token, alias)) {
        return id;
      }
    }

    const byName = catalogue.find((s) => {
      const name = normalizeToken(s.displayName);
      return token === name || containsWords(token, name);
    });
    if (byName) {
      return byName.id;
    }
  }

  if (categoryHint && CATEGORY_CAPABILITY[categoryHint]) {
    return resolveByCapabilities(provider, CATEGORY_CAPABILITY[categoryHint]!, "balanced");
  }

  return null;
}
