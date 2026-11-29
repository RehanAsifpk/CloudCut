// Pricing specs: which official price-list rows back each catalogue service.
// AWS rows come from the AWS Price List bulk API (OnDemand terms), Azure rows from the Azure Retail Prices API.
// Each meter declares the usage dimension it consumes (base units) and how many base units one priced unit covers.
//
// Usage dimensions (base units) are documented in src/pricing/meters.ts.

const AWS = "us-east-1";
const AZ_EASTUS = "armRegionName eq 'eastus' and priceType eq 'Consumption'";

const awsMeter = (key, label, dimension, unit, unitQuantity, src, extra = {}) => ({
  key,
  label,
  dimension,
  unit,
  unitQuantity,
  aws: { region: AWS, ...src },
  ...extra,
});

const azMeter = (key, label, dimension, unit, unitQuantity, src, extra = {}) => ({
  key,
  label,
  dimension,
  unit,
  unitQuantity,
  azure: src,
  ...extra,
});

const ec2Sku = (name, vcpu, memoryGb) => ({
  name,
  vcpu,
  memoryGb,
  aws: {
    offer: "AmazonEC2",
    region: AWS,
    usageType: `BoxUsage:${name}`,
    where: { "Operating System": "Linux", "Pre Installed S/W": "NA", CapacityStatus: "Used", Tenancy: "Shared" },
  },
});

const rdsSku = (name, engine, vcpu, memoryGb) => ({
  name,
  vcpu,
  memoryGb,
  aws: {
    offer: "AmazonRDS",
    region: AWS,
    usageType: `InstanceUsage:${name}`,
    where: { "Database Engine": engine, "Deployment Option": "Single-AZ" },
  },
});

const azVmSku = (name, armSkuName, vcpu, memoryGb) => ({
  name,
  vcpu,
  memoryGb,
  azure: {
    filter: `serviceName eq 'Virtual Machines' and ${AZ_EASTUS} and armSkuName eq '${armSkuName}'`,
    exclude: { productName: /Windows|Cloud Services/i, skuName: /Spot|Low Priority/i },
  },
});

export const AWS_PRICING_SPECS = [
  // ---------- compute ----------
  {
    id: "aws-lambda",
    usageKind: "functions",
    meters: [
      awsMeter("requests", "Invocations", "requests", "1M requests", 1e6, {
        offer: "AWSLambda",
        usageType: "Request",
        freeUsageType: "Global-Request",
      }),
      awsMeter("compute", "Compute (x86)", "gbSeconds", "GB-second", 1, {
        offer: "AWSLambda",
        usageType: "Lambda-GB-Second",
        freeUsageType: "Global-Lambda-GB-Second",
      }),
    ],
    caveats: ["x86 rate; Arm/Graviton is ~20% cheaper per GB-second.", "Free tier applied: 1M requests and 400,000 GB-seconds per month."],
  },
  {
    id: "aws-ecs-fargate",
    usageKind: "containers",
    meters: [
      awsMeter("vcpu", "vCPU", "vcpuHours", "vCPU-hour", 1, { offer: "AmazonECS", usageType: "USE1-Fargate-vCPU-Hours:perCPU" }),
      awsMeter("memory", "Memory", "memoryGbHours", "GB-hour", 1, { offer: "AmazonECS", usageType: "USE1-Fargate-GB-Hours" }),
    ],
    caveats: ["Linux/x86 rates; Graviton is ~20% cheaper.", "Tasks bill per second while running; always-on services run 730 h/month."],
  },
  {
    id: "aws-app-runner",
    usageKind: "containers",
    meters: [
      awsMeter("vcpu", "Active vCPU", "vcpuHours", "vCPU-hour", 1, { offer: "AWSAppRunner", usageType: "USE1-AppRunner-vCPU-hours" }),
      awsMeter("memory", "Memory", "memoryGbHours", "GB-hour", 1, { offer: "AWSAppRunner", usageType: "USE1-AppRunner-GB-hours" }),
    ],
    caveats: ["Provisioned (idle) instances bill memory only; vCPU bills while handling requests."],
  },
  {
    id: "aws-ec2",
    usageKind: "instance",
    skus: [ec2Sku("t4g.small", 2, 2), ec2Sku("t4g.medium", 2, 4), ec2Sku("m7g.large", 2, 8), ec2Sku("c7g.xlarge", 4, 8)],
    skuByStrategy: { "cost-conscious": "t4g.small", balanced: "t4g.medium", serverless: "t4g.small", "scalability-focused": "m7g.large" },
    meters: [{ key: "instances", label: "Instance hours", dimension: "instanceHours", unit: "instance-hour", unitQuantity: 1, sku: true }],
    caveats: ["Linux on-demand, shared tenancy; EBS volumes, snapshots and data transfer not included.", "Savings Plans / Reserved Instances reduce cost 30-60% for steady load."],
  },
  {
    id: "aws-eks",
    usageKind: "kubernetes",
    skus: [ec2Sku("t4g.medium", 2, 4), ec2Sku("m7g.large", 2, 8), ec2Sku("m7g.xlarge", 4, 16)],
    skuByStrategy: { "cost-conscious": "t4g.medium", balanced: "m7g.large", serverless: "t4g.medium", "scalability-focused": "m7g.xlarge" },
    meters: [
      awsMeter("control-plane", "Cluster control plane", "resourceHours", "cluster-hour", 1, { offer: "AmazonEKS", usageType: "USE1-AmazonEKS-Hours:perCluster" }),
      { key: "nodes", label: "Worker node hours (EC2)", dimension: "instanceHours", unit: "node-hour", unitQuantity: 1, sku: true },
    ],
    caveats: ["Standard-support Kubernetes version; extended support is $0.60/cluster-hour.", "Node EBS volumes and load balancers not included."],
  },
  {
    id: "aws-batch",
    usageKind: "batch-containers",
    meters: [
      awsMeter("vcpu", "Fargate vCPU (job runtime)", "vcpuHours", "vCPU-hour", 1, { offer: "AmazonECS", usageType: "USE1-Fargate-vCPU-Hours:perCPU" }),
      awsMeter("memory", "Fargate memory (job runtime)", "memoryGbHours", "GB-hour", 1, { offer: "AmazonECS", usageType: "USE1-Fargate-GB-Hours" }),
    ],
    caveats: ["AWS Batch itself is free; cost is the Fargate (or EC2) capacity used by jobs."],
  },
  {
    id: "aws-amplify-hosting",
    usageKind: "web-hosting",
    meters: [
      awsMeter("build", "Build minutes", "buildMinutes", "build-minute", 1, { offer: "AWSAmplify", usageType: "USE1-BuildDuration" }),
      awsMeter("storage", "Hosted storage", "storageGb", "GB-month", 1, { offer: "AWSAmplify", usageType: "USE1-DataStorage" }),
      awsMeter("transfer", "Data transfer out", "transferGb", "GB", 1, { offer: "AWSAmplify", usageType: "USE1-DataTransferOut" }),
      awsMeter("ssr-requests", "SSR requests", "requests", "1M requests", 1e6, { offer: "AWSAmplify", usageType: "USE1-HostingComputeRequestCount" }),
      awsMeter("ssr-duration", "SSR compute", "gbHours", "GB-hour", 1, { offer: "AWSAmplify", usageType: "USE1-HostingComputeRequestDuration", sourceUnitQuantity: 1 / 3600 }),
    ],
    caveats: ["Static sites only pay storage + transfer; SSR frameworks add request and GB-hour charges."],
  },

  // ---------- network / edge ----------
  {
    id: "aws-api-gateway-http",
    usageKind: "api-gateway",
    meters: [awsMeter("requests", "HTTP API requests", "requests", "1M requests", 1e6, { offer: "AmazonApiGateway", usageType: "USE1-ApiGatewayHttpRequest" })],
    caveats: ["HTTP APIs: JWT authorizers, no usage plans/API keys. REST APIs cost $3.50/M."],
  },
  {
    id: "aws-api-gateway-rest",
    usageKind: "api-gateway",
    meters: [awsMeter("requests", "REST API requests", "requests", "1M requests", 1e6, { offer: "AmazonApiGateway", usageType: "USE1-ApiGatewayRequest" })],
    caveats: ["Optional response caching is billed hourly and not included."],
  },
  {
    id: "aws-api-gateway-websocket",
    usageKind: "realtime",
    meters: [
      awsMeter("messages", "WebSocket messages (32 KB units)", "messages", "1M messages", 1e6, { offer: "AmazonApiGateway", usageType: "USE1-ApiGatewayMessage" }),
      awsMeter("connection-minutes", "Connection minutes", "connectionMinutes", "1M minutes", 1e6, { offer: "AmazonApiGateway", usageType: "USE1-ApiGatewayMinute" }),
    ],
    caveats: [],
  },
  {
    id: "aws-appsync",
    usageKind: "graphql",
    meters: [
      awsMeter("operations", "Query/mutation operations", "requests", "1M operations", 1e6, { offer: "AWSAppSync", usageType: "USE1-GraphQLInvocation" }),
      awsMeter("realtime-updates", "Real-time updates", "messages", "1M updates", 1e6, { offer: "AWSAppSync", usageType: "USE1-GraphQLNotification" }),
      awsMeter("connection-minutes", "Subscription connection minutes", "connectionMinutes", "1M minutes", 1e6, { offer: "AWSAppSync", usageType: "USE1-ConnectionDuration" }),
    ],
    caveats: [],
  },
  {
    id: "aws-cloudfront",
    usageKind: "cdn",
    meters: [
      awsMeter("transfer", "Data transfer out (US/EU)", "transferGb", "GB", 1, { offer: "AmazonCloudFront", region: "aws-other", usageType: "US-DataTransfer-Out-Bytes" }),
      awsMeter("requests", "HTTPS requests", "requests", "10K requests", 1e4, { offer: "AmazonCloudFront", region: "aws-other", usageType: "US-Requests-Tier2-HTTPS" }),
    ],
    caveats: ["Pay-as-you-go rates; the always-free allowance (1 TB, 10M requests/month) and flat-rate plans are not applied."],
  },
  {
    id: "aws-alb",
    usageKind: "load-balancer",
    meters: [
      awsMeter("hours", "Load balancer hours", "resourceHours", "ALB-hour", 1, { offer: "AWSELB", usageType: "LoadBalancerUsage", where: { "Product Family": "Load Balancer-Application" } }),
      awsMeter("lcu", "Load balancer capacity units", "capacityUnitHours", "LCU-hour", 1, { offer: "AWSELB", usageType: "LCUUsage", where: { "Product Family": "Load Balancer-Application" } }),
    ],
    caveats: [],
  },
  {
    id: "aws-route53",
    usageKind: "dns",
    meters: [
      awsMeter("zones", "Hosted zones", "monthlyUnits", "zone-month", 1, { offer: "AmazonRoute53", region: "aws-other", usageType: "HostedZone" }),
      awsMeter("queries", "Standard queries", "dnsQueries", "1M queries", 1e6, { offer: "AmazonRoute53", region: "aws-other", usageType: "DNS-Queries" }),
    ],
    caveats: ["Queries to alias records pointing at AWS resources are free."],
  },
  {
    id: "aws-waf",
    usageKind: "waf",
    meters: [
      awsMeter("web-acl", "Web ACL", "monthlyUnits", "web ACL-month", 1, { offer: "awswaf", usageType: "USE1-WebACLV2" }),
      awsMeter("rules", "Rules / managed rule groups", "wafRules", "rule-month", 1, { offer: "awswaf", usageType: "USE1-RuleV2" }),
      awsMeter("requests", "Inspected requests", "requests", "1M requests", 1e6, { offer: "awswaf", usageType: "USE1-RequestV2-Tier1" }),
    ],
    caveats: ["Bot Control / Fraud Control managed rules are extra."],
  },
  {
    id: "aws-nat-gateway",
    usageKind: "nat",
    meters: [
      awsMeter("hours", "NAT gateway hours", "resourceHours", "gateway-hour", 1, { offer: "AmazonEC2", usageType: "NatGateway-Hours" }),
      awsMeter("processed", "Data processed", "processedGb", "GB", 1, { offer: "AmazonEC2", usageType: "NatGateway-Bytes" }),
    ],
    caveats: ["One gateway per AZ for high availability multiplies the hourly cost."],
  },

  // ---------- integration ----------
  {
    id: "aws-sqs",
    usageKind: "queue",
    meters: [awsMeter("requests", "Standard queue requests (64 KB chunks)", "requests", "1M requests", 1e6, { offer: "AWSQueueService", usageType: "Requests-RBP", freeUsageType: "Global-Requests" })],
    caveats: ["Each message usually costs 3 requests (send, receive, delete); long polling avoids empty receives.", "FIFO queues cost $0.50/M."],
  },
  {
    id: "aws-sns",
    usageKind: "pubsub",
    meters: [
      awsMeter("publishes", "Publish requests", "requests", "1M requests", 1e6, { offer: "AmazonSNS", usageType: "Requests-Tier1" }),
      awsMeter("http", "HTTP/S deliveries", "messages", "100K deliveries", 1e5, { offer: "AmazonSNS", usageType: "DeliveryAttempts-HTTP" }),
      awsMeter("email", "Email deliveries", "emails", "100K deliveries", 1e5, { offer: "AmazonSNS", usageType: "DeliveryAttempts-SMTP" }),
    ],
    caveats: ["Deliveries to SQS and Lambda are free. SMS is billed by AWS End User Messaging per destination country (not included)."],
  },
  {
    id: "aws-eventbridge",
    usageKind: "events",
    meters: [awsMeter("events", "Custom events published", "events", "1M events", 1e6, { offer: "AWSEvents", usageType: "USE1-Event-64K-Chunks" })],
    caveats: ["Events from AWS services on the default bus are free."],
  },
  {
    id: "aws-eventbridge-scheduler",
    usageKind: "scheduler",
    meters: [awsMeter("invocations", "Scheduled invocations", "invocations", "1M invocations", 1e6, { offer: "AWSEvents", usageType: "USE1-ScheduledInvocation" })],
    caveats: ["First 14M invocations per month are free (AWS free tier, not applied)."],
  },
  {
    id: "aws-step-functions",
    usageKind: "workflow",
    meters: [awsMeter("transitions", "Standard workflow state transitions", "stateTransitions", "1K transitions", 1e3, { offer: "AmazonStates", usageType: "USE1-StateTransition", freeUsageType: "Global-StateTransition" })],
    caveats: ["Express workflows are billed per request + GB-second instead and are cheaper for high-volume short workflows."],
  },
  {
    id: "aws-kinesis-data-streams",
    usageKind: "stream",
    meters: [
      awsMeter("stream-hours", "On-demand stream hours", "resourceHours", "stream-hour", 1, { offer: "AmazonKinesis", usageType: "OnDemand-StreamHour" }),
      awsMeter("ingest", "Data ingested", "processedGb", "GB", 1, { offer: "AmazonKinesis", usageType: "OnDemand-BilledIncomingBytes" }),
      awsMeter("egress", "Data retrieved", "readGb", "GB", 1, { offer: "AmazonKinesis", usageType: "OnDemand-BilledOutgoingBytes" }),
    ],
    caveats: ["Provisioned mode ($0.015/shard-hour) is cheaper for steady, predictable throughput."],
  },
  {
    id: "aws-kinesis-firehose",
    usageKind: "stream-delivery",
    meters: [awsMeter("ingest", "Data ingested (5 KB increments)", "processedGb", "GB", 1, { offer: "AmazonKinesisFirehose", usageType: "USE1-BilledBytes" })],
    caveats: ["Format conversion and dynamic partitioning are extra."],
  },
  {
    id: "aws-msk",
    usageKind: "kafka",
    skus: [
      { name: "kafka.t3.small", vcpu: 2, memoryGb: 2, aws: { offer: "AmazonMSK", region: AWS, usageType: "USE1-Kafka.t3.small" } },
      { name: "kafka.m7g.large", vcpu: 2, memoryGb: 8, aws: { offer: "AmazonMSK", region: AWS, usageType: "USE1-Kafka.m7g.large" } },
    ],
    skuByStrategy: { "cost-conscious": "kafka.t3.small", balanced: "kafka.m7g.large", serverless: "kafka.t3.small", "scalability-focused": "kafka.m7g.large" },
    meters: [
      { key: "brokers", label: "Broker hours", dimension: "instanceHours", unit: "broker-hour", unitQuantity: 1, sku: true },
      awsMeter("storage", "Broker storage", "storageGb", "GB-month", 1, { offer: "AmazonMSK", usageType: "USE1-Kafka.Storage.GP2" }),
    ],
    caveats: ["Three brokers across three AZs is the production minimum."],
  },

  // ---------- data ----------
  {
    id: "aws-rds-postgres",
    usageKind: "database-instance",
    skus: [
      rdsSku("db.t4g.micro", "PostgreSQL", 2, 1),
      rdsSku("db.t4g.small", "PostgreSQL", 2, 2),
      rdsSku("db.t4g.medium", "PostgreSQL", 2, 4),
      rdsSku("db.m7g.large", "PostgreSQL", 2, 8),
      rdsSku("db.r7g.large", "PostgreSQL", 2, 16),
    ],
    skuByStrategy: { "cost-conscious": "db.t4g.micro", balanced: "db.t4g.medium", serverless: "db.t4g.small", "scalability-focused": "db.m7g.large" },
    meters: [
      { key: "instance", label: "DB instance hours", dimension: "instanceHours", unit: "instance-hour", unitQuantity: 1, sku: true },
      awsMeter("storage", "gp3 storage", "storageGb", "GB-month", 1, { offer: "AmazonRDS", usageType: "RDS:GP3-Storage", where: { "Database Engine": "PostgreSQL", "Deployment Option": "Single-AZ" } }),
    ],
    caveats: ["Single-AZ rates; Multi-AZ doubles instance and storage cost.", "Backup storage up to the provisioned size is free."],
  },
  {
    id: "aws-rds-mysql",
    usageKind: "database-instance",
    skus: [
      rdsSku("db.t4g.micro", "MySQL", 2, 1),
      rdsSku("db.t4g.small", "MySQL", 2, 2),
      rdsSku("db.t4g.medium", "MySQL", 2, 4),
      rdsSku("db.m7g.large", "MySQL", 2, 8),
    ],
    skuByStrategy: { "cost-conscious": "db.t4g.micro", balanced: "db.t4g.medium", serverless: "db.t4g.small", "scalability-focused": "db.m7g.large" },
    meters: [
      { key: "instance", label: "DB instance hours", dimension: "instanceHours", unit: "instance-hour", unitQuantity: 1, sku: true },
      awsMeter("storage", "gp3 storage", "storageGb", "GB-month", 1, { offer: "AmazonRDS", usageType: "RDS:GP3-Storage", where: { "Database Engine": "MySQL", "Deployment Option": "Single-AZ" } }),
    ],
    caveats: ["Single-AZ rates; Multi-AZ doubles instance and storage cost."],
  },
  {
    id: "aws-aurora-serverless-v2",
    usageKind: "serverless-sql",
    meters: [
      awsMeter("acu", "Aurora capacity units", "capacityUnitHours", "ACU-hour", 1, { offer: "AmazonRDS", usageType: "Aurora:ServerlessV2Usage", where: { "Database Engine": "Aurora PostgreSQL" } }),
      awsMeter("storage", "Cluster storage", "storageGb", "GB-month", 1, { offer: "AmazonRDS", usageType: "Aurora:StorageUsage", where: { "Database Engine": "Aurora PostgreSQL" } }),
      awsMeter("io", "I/O requests", "ioRequests", "1M requests", 1e6, { offer: "AmazonRDS", usageType: "Aurora:StorageIOUsage", where: { "Database Engine": "Aurora PostgreSQL" } }),
    ],
    caveats: ["Scales in 0.5 ACU steps; can auto-pause to 0 ACU when idle (resume adds seconds of latency)."],
  },
  {
    id: "aws-dynamodb",
    usageKind: "nosql-requests",
    meters: [
      awsMeter("reads", "On-demand read request units", "readUnits", "1M RRU", 1e6, { offer: "AmazonDynamoDB", usageType: "ReadRequestUnits" }),
      awsMeter("writes", "On-demand write request units", "writeUnits", "1M WRU", 1e6, { offer: "AmazonDynamoDB", usageType: "WriteRequestUnits" }),
      awsMeter("storage", "Table storage", "storageGb", "GB-month", 1, { offer: "AmazonDynamoDB", usageType: "TimedStorage-ByteHrs" }),
    ],
    caveats: ["Standard table class; first 25 GB storage free."],
  },
  {
    id: "aws-documentdb",
    usageKind: "database-instance",
    skus: [
      { name: "db.t4g.medium", vcpu: 2, memoryGb: 4, aws: { offer: "AmazonDocDB", region: AWS, usageType: "InstanceUsage:db.t4g.medium" } },
      { name: "db.r6g.large", vcpu: 2, memoryGb: 16, aws: { offer: "AmazonDocDB", region: AWS, usageType: "InstanceUsage:db.r6g.large" } },
    ],
    skuByStrategy: { "cost-conscious": "db.t4g.medium", balanced: "db.t4g.medium", serverless: "db.t4g.medium", "scalability-focused": "db.r6g.large" },
    meters: [
      { key: "instance", label: "Instance hours", dimension: "instanceHours", unit: "instance-hour", unitQuantity: 1, sku: true },
      awsMeter("storage", "Storage", "storageGb", "GB-month", 1, { offer: "AmazonDocDB", usageType: "StorageUsage" }),
      awsMeter("io", "I/O requests", "ioRequests", "1M requests", 1e6, { offer: "AmazonDocDB", usageType: "StorageIOUsage" }),
    ],
    caveats: ["MongoDB-compatible API (not every MongoDB feature)."],
  },
  {
    id: "aws-elasticache-redis",
    usageKind: "cache-instance",
    skus: [
      { name: "cache.t4g.micro", vcpu: 2, memoryGb: 0.5, aws: { offer: "AmazonElastiCache", region: AWS, usageType: "NodeUsage:cache.t4g.micro", where: { "Cache Engine": "Redis" } } },
      { name: "cache.t4g.small", vcpu: 2, memoryGb: 1.37, aws: { offer: "AmazonElastiCache", region: AWS, usageType: "NodeUsage:cache.t4g.small", where: { "Cache Engine": "Redis" } } },
      { name: "cache.t4g.medium", vcpu: 2, memoryGb: 3.09, aws: { offer: "AmazonElastiCache", region: AWS, usageType: "NodeUsage:cache.t4g.medium", where: { "Cache Engine": "Redis" } } },
      { name: "cache.m7g.large", vcpu: 2, memoryGb: 6.38, aws: { offer: "AmazonElastiCache", region: AWS, usageType: "NodeUsage:cache.m7g.large", where: { "Cache Engine": "Redis" } } },
    ],
    skuByStrategy: { "cost-conscious": "cache.t4g.micro", balanced: "cache.t4g.small", serverless: "cache.t4g.micro", "scalability-focused": "cache.m7g.large" },
    meters: [{ key: "nodes", label: "Cache node hours", dimension: "instanceHours", unit: "node-hour", unitQuantity: 1, sku: true }],
    caveats: ["Redis OSS rates; the Valkey engine is ~20% cheaper. A replica for failover doubles node cost."],
  },
  {
    id: "aws-opensearch",
    usageKind: "search-instance",
    skus: [
      { name: "t3.small.search", vcpu: 2, memoryGb: 2, aws: { offer: "AmazonES", region: AWS, usageType: "ESInstance:t3.small" } },
      { name: "t3.medium.search", vcpu: 2, memoryGb: 4, aws: { offer: "AmazonES", region: AWS, usageType: "ESInstance:t3.medium" } },
      { name: "m7g.large.search", vcpu: 2, memoryGb: 8, aws: { offer: "AmazonES", region: AWS, usageType: "ESInstance:m7g.large" } },
    ],
    skuByStrategy: { "cost-conscious": "t3.small.search", balanced: "t3.medium.search", serverless: "t3.small.search", "scalability-focused": "m7g.large.search" },
    meters: [
      { key: "nodes", label: "Data node hours", dimension: "instanceHours", unit: "node-hour", unitQuantity: 1, sku: true },
      awsMeter("storage", "gp3 storage", "storageGb", "GB-month", 1, { offer: "AmazonES", usageType: "ES:GP3-Storage" }),
    ],
    caveats: ["Production domains use 2-3 data nodes across AZs (plus dedicated masters at scale)."],
  },
  {
    id: "aws-redshift-serverless",
    usageKind: "warehouse",
    meters: [
      awsMeter("rpu", "Redshift processing units", "capacityUnitHours", "RPU-hour", 1, { offer: "AmazonRedshift", usageType: "USE1-Redshift:ServerlessUsage" }),
      awsMeter("storage", "Managed storage", "storageGb", "GB-month", 1, { offer: "AmazonRedshift", usageType: "USE1-RMS:Serverless" }),
    ],
    caveats: ["Billed per second with a 60-second minimum; base capacity starts at 4 RPU (8 RPU default)."],
  },

  // ---------- storage ----------
  {
    id: "aws-s3",
    usageKind: "object-storage",
    meters: [
      awsMeter("storage", "S3 Standard storage", "storageGb", "GB-month", 1, { offer: "AmazonS3", usageType: "TimedStorage-ByteHrs" }),
      awsMeter("writes", "PUT/COPY/POST/LIST requests", "writeRequests", "1K requests", 1e3, { offer: "AmazonS3", usageType: "Requests-Tier1" }),
      awsMeter("reads", "GET and other requests", "readRequests", "1K requests", 1e3, { offer: "AmazonS3", usageType: "Requests-Tier2" }),
      awsMeter("cool-storage", "S3 Standard-IA storage (lifecycle cool tier)", "coolStorageGb", "GB-month", 1, { offer: "AmazonS3", usageType: "TimedStorage-SIA-ByteHrs" }),
      awsMeter("cold-storage", "S3 Glacier Instant Retrieval storage (lifecycle cold tier)", "coldStorageGb", "GB-month", 1, { offer: "AmazonS3", usageType: "TimedStorage-GIR-ByteHrs" }),
      awsMeter("cool-transitions", "Lifecycle transitions to Standard-IA", "coolTransitionRequests", "1K requests", 1e3, { offer: "AmazonS3", usageType: "Requests-SIA-Tier1" }),
      awsMeter("cold-transitions", "Lifecycle transitions to Glacier Instant Retrieval", "coldTransitionRequests", "1K requests", 1e3, { offer: "AmazonS3", usageType: "Requests-GIR-Tier1" }),
      awsMeter("cool-retrieval", "Standard-IA data retrieval", "coolRetrievalGb", "GB", 1, { offer: "AmazonS3", usageType: "Retrieval-SIA" }),
      awsMeter("cold-retrieval", "Glacier Instant Retrieval data retrieval", "coldRetrievalGb", "GB", 1, { offer: "AmazonS3", usageType: "Retrieval-GIR" }),
    ],
    caveats: [
      "Internet egress is billed separately (first 100 GB/month free) unless served through CloudFront.",
      "Standard-IA has a 30-day and Glacier Instant Retrieval a 90-day minimum storage duration; objects under 128 KB are billed as 128 KB in both.",
    ],
  },
  {
    id: "aws-s3-glacier-deep-archive",
    usageKind: "archive-storage",
    meters: [awsMeter("storage", "Deep Archive storage", "storageGb", "GB-month", 1, { offer: "AmazonS3GlacierDeepArchive", usageType: "TimedStorage-GDA-ByteHrs" })],
    caveats: ["Retrieval takes 12-48 hours and is billed per GB; 180-day minimum storage duration."],
  },
  {
    id: "aws-efs",
    usageKind: "file-storage",
    meters: [awsMeter("storage", "EFS Standard storage", "storageGb", "GB-month", 1, { offer: "AmazonEFS", usageType: "USE1-TimedStorage-ByteHrs" })],
    caveats: ["Infrequent-access tier ($0.025/GB) via lifecycle policies lowers cost for cold files."],
  },
  {
    id: "aws-ecr",
    usageKind: "registry",
    meters: [awsMeter("storage", "Image storage", "storageGb", "GB-month", 1, { offer: "AmazonECR", usageType: "TimedStorage-ByteHrs" })],
    caveats: [],
  },

  // ---------- analytics ----------
  {
    id: "aws-glue",
    usageKind: "etl",
    meters: [awsMeter("dpu", "Spark ETL job DPU-hours", "capacityUnitHours", "DPU-hour", 1, { offer: "AWSGlue", usageType: "USE1-ETL-DPU-Hour" })],
    caveats: ["Billed per second (1-minute minimum); Flex execution is $0.29/DPU-hour for non-urgent jobs."],
  },
  {
    id: "aws-athena",
    usageKind: "query-scan",
    meters: [awsMeter("scanned", "Data scanned", "dataScannedTb", "TB scanned", 1, { offer: "AmazonAthena", usageType: "USE1-DataScannedInTB" })],
    caveats: ["10 MB minimum per query; columnar formats (Parquet) and partitioning cut scanned data dramatically."],
  },
  {
    id: "aws-emr-serverless",
    usageKind: "spark",
    meters: [
      awsMeter("vcpu", "vCPU", "vcpuHours", "vCPU-hour", 1, { offer: "ElasticMapReduce", usageType: "USE1-EMR-SERVERLESS-vCPUHours" }),
      awsMeter("memory", "Memory", "memoryGbHours", "GB-hour", 1, { offer: "ElasticMapReduce", usageType: "USE1-EMR-SERVERLESS-MemoryGBHours" }),
    ],
    caveats: ["x86 rates; billed per second from worker start to stop."],
  },

  // ---------- AI / ML ----------
  {
    id: "aws-bedrock",
    usageKind: "llm",
    meters: [
      awsMeter("input", "Input tokens (Amazon Nova Lite)", "inputTokensK", "1K tokens", 1, { offer: "AmazonBedrock", usageType: "USE1-NovaLite-input-tokens" }),
      awsMeter("output", "Output tokens (Amazon Nova Lite)", "outputTokensK", "1K tokens", 1, { offer: "AmazonBedrock", usageType: "USE1-NovaLite-output-tokens" }),
    ],
    caveats: ["Priced with Amazon Nova Lite; larger models (Claude, Nova Pro) cost 10-50x more per token."],
  },
  {
    id: "aws-sagemaker",
    usageKind: "ml-endpoint",
    skus: [
      { name: "ml.t2.medium", vcpu: 2, memoryGb: 4, aws: { offer: "AmazonSageMaker", region: AWS, usageType: "USE1-Host:ml.t2.medium" } },
      { name: "ml.m5.large", vcpu: 2, memoryGb: 8, aws: { offer: "AmazonSageMaker", region: AWS, usageType: "USE1-Host:ml.m5.large" } },
      { name: "ml.g5.xlarge", vcpu: 4, memoryGb: 16, aws: { offer: "AmazonSageMaker", region: AWS, usageType: "USE1-Host:ml.g5.xlarge" } },
    ],
    skuByStrategy: { "cost-conscious": "ml.t2.medium", balanced: "ml.m5.large", serverless: "ml.t2.medium", "scalability-focused": "ml.g5.xlarge" },
    meters: [{ key: "endpoint", label: "Real-time endpoint instance hours", dimension: "instanceHours", unit: "instance-hour", unitQuantity: 1, sku: true }],
    caveats: ["Training jobs and notebooks are billed separately; serverless inference is an alternative for spiky traffic."],
  },
  {
    id: "aws-textract",
    usageKind: "document-ai",
    meters: [awsMeter("pages", "DetectDocumentText pages", "pages", "1K pages", 1e3, { offer: "AmazonTextract", usageType: "USE1-SyncTextPagesProcessed" })],
    caveats: ["Text detection rate; AnalyzeDocument forms/tables is $0.05-$0.065 per page."],
  },
  {
    id: "aws-rekognition",
    usageKind: "image-ai",
    meters: [awsMeter("images", "Images analysed (Group 1 APIs)", "images", "1K images", 1e3, { offer: "AmazonRekognition", usageType: "USE1-Group1-ImagesProcessed" })],
    caveats: [],
  },
  {
    id: "aws-comprehend",
    usageKind: "text-ai",
    meters: [awsMeter("units", "Entity detection (100-character units)", "textUnits", "1K units", 1e3, { offer: "comprehend", usageType: "USE1-DetectEntities" })],
    caveats: ["3-unit (300 character) minimum per request."],
  },
  {
    id: "aws-transcribe",
    usageKind: "speech-ai",
    meters: [awsMeter("audio", "Batch/streaming audio", "audioMinutes", "audio minute", 1, { offer: "transcribe", usageType: "USE1-TranscribeAudio", sourceUnitQuantity: 1 / 60 })],
    caveats: ["Billed per second with a 15-second minimum per request."],
  },

  // ---------- identity / security ----------
  {
    id: "aws-cognito",
    usageKind: "auth",
    meters: [awsMeter("mau", "Monthly active users (Essentials)", "mau", "MAU", 1, { offer: "AmazonCognito", usageType: "USE1-CognitoEssentialsMAU", freeUsageType: "Global-CognitoFreeTierMAU" })],
    caveats: ["Essentials tier; the Lite tier is $0.0055/MAU. SAML/OIDC federated users and Plus tier cost more."],
  },
  {
    id: "aws-secrets-manager",
    usageKind: "secrets",
    meters: [
      awsMeter("secrets", "Secrets stored", "monthlyUnits", "secret-month", 1, { offer: "AWSSecretsManager", usageType: "USE1-AWSSecretsManager-Secrets" }),
      awsMeter("api", "API calls", "requests", "10K calls", 1e4, { offer: "AWSSecretsManager", usageType: "USE1-AWSSecretsManagerAPIRequest" }),
    ],
    caveats: [],
  },
  {
    id: "aws-kms",
    usageKind: "kms",
    meters: [
      awsMeter("keys", "Customer managed keys", "monthlyUnits", "key-month", 1, { offer: "awskms", usageType: "us-east-1-KMS-Keys" }),
      awsMeter("requests", "API requests", "requests", "10K requests", 1e4, { offer: "awskms", usageType: "us-east-1-KMS-Requests", freeUsageType: "Global-KMS-Requests" }),
    ],
    caveats: ["AWS-managed keys are free."],
  },
  {
    id: "aws-ses",
    usageKind: "email",
    meters: [awsMeter("emails", "Outbound email recipients", "emails", "1K emails", 1e3, { offer: "AmazonSES", usageType: "Recipients" })],
    caveats: ["Dedicated IPs and Virtual Deliverability Manager are extra; attachments add $0.12/GB."],
  },

  // ---------- observability ----------
  {
    id: "aws-cloudwatch",
    usageKind: "observability",
    meters: [
      awsMeter("logs-ingest", "Log ingestion", "logsGb", "GB", 1, { offer: "AmazonCloudWatch", usageType: "DataProcessing-Bytes" }),
      awsMeter("logs-storage", "Log storage", "logStorageGb", "GB-month", 1, { offer: "AmazonCloudWatch", usageType: "TimedStorage-ByteHrs" }),
      awsMeter("metrics", "Custom metrics", "metrics", "metric-month", 1, { offer: "AmazonCloudWatch", usageType: "CW:MetricMonitorUsage" }),
      awsMeter("alarms", "Standard alarms", "alarms", "alarm-month", 1, { offer: "AmazonCloudWatch", usageType: "CW:AlarmMonitorUsage" }),
    ],
    caveats: ["Always-free allowance (5 GB logs, 10 metrics, 10 alarms) not applied."],
  },
  {
    id: "aws-xray",
    usageKind: "tracing",
    meters: [awsMeter("traces", "Traces recorded", "traces", "1M traces", 1e6, { offer: "AWSXRay", usageType: "USE1-XRay-TracesStored", freeUsageType: "Global-XRay-TracesStored" })],
    caveats: [],
  },
  {
    id: "aws-iot-core",
    usageKind: "iot",
    meters: [
      awsMeter("messages", "Messages (5 KB units)", "messages", "1M messages", 1e6, { offer: "AWSIoT", usageType: "USE1-Messages" }),
      awsMeter("connectivity", "Connection minutes", "connectionMinutes", "1M minutes", 1e6, { offer: "AWSIoT", usageType: "USE1-ConnectionMinutes" }),
      awsMeter("rules", "Rules triggered", "events", "1M rules", 1e6, { offer: "AWSIoT", usageType: "USE1-RulesTriggered" }),
    ],
    caveats: [],
  },
];

export const AZURE_PRICING_SPECS = [
  // ---------- compute ----------
  {
    id: "azure-functions",
    usageKind: "functions",
    meters: [
      azMeter("executions", "On-demand executions (Flex Consumption)", "requests", "1M executions", 1e6, {
        filter: `serviceName eq 'Functions' and ${AZ_EASTUS}`,
        product: "Flex Consumption",
        sku: "On Demand",
        meter: "On Demand Total Executions",
        sourceUnitQuantity: 10,
      }),
      azMeter("compute", "On-demand execution time (Flex Consumption)", "gbSeconds", "GB-second", 1, {
        filter: `serviceName eq 'Functions' and ${AZ_EASTUS}`,
        product: "Flex Consumption",
        sku: "On Demand",
        meter: "On Demand Execution Time",
      }),
    ],
    caveats: ["Flex Consumption plan (the recommended serverless plan); monthly free grant of 250K executions and 100K GB-s applied.", "Always-ready instances, if configured, add a baseline cost."],
  },
  {
    id: "azure-durable-functions",
    usageKind: "functions",
    meters: [
      azMeter("executions", "Orchestrator/activity executions", "requests", "1M executions", 1e6, {
        filter: `serviceName eq 'Functions' and ${AZ_EASTUS}`,
        product: "Flex Consumption",
        sku: "On Demand",
        meter: "On Demand Total Executions",
        sourceUnitQuantity: 10,
      }),
      azMeter("compute", "Execution time", "gbSeconds", "GB-second", 1, {
        filter: `serviceName eq 'Functions' and ${AZ_EASTUS}`,
        product: "Flex Consumption",
        sku: "On Demand",
        meter: "On Demand Execution Time",
      }),
    ],
    caveats: ["Durable Functions run on the Functions plan; orchestration state lives in the linked storage account (small extra cost)."],
  },
  {
    id: "azure-app-service",
    usageKind: "instance",
    skus: [
      { name: "B1", vcpu: 1, memoryGb: 1.75, azure: { filter: `serviceName eq 'Azure App Service' and ${AZ_EASTUS} and skuName eq 'B1'`, product: "Azure App Service Basic Plan - Linux", meter: "B1" } },
      { name: "S1", vcpu: 1, memoryGb: 1.75, azure: { filter: `serviceName eq 'Azure App Service' and ${AZ_EASTUS} and skuName eq 'S1'`, product: "Azure App Service Standard Plan - Linux", meter: "S1 App" } },
      { name: "P0v3", vcpu: 1, memoryGb: 4, azure: { filter: `serviceName eq 'Azure App Service' and ${AZ_EASTUS} and skuName eq 'P0v3'`, product: "Azure App Service Premium v3 Plan - Linux", meter: "P0v3 App" } },
      { name: "P1v3", vcpu: 2, memoryGb: 8, azure: { filter: `serviceName eq 'Azure App Service' and ${AZ_EASTUS} and skuName eq 'P1 v3'`, product: "Azure App Service Premium v3 Plan - Linux", meter: "P1 v3 App" } },
    ],
    skuByStrategy: { "cost-conscious": "B1", balanced: "P0v3", serverless: "B1", "scalability-focused": "P1v3" },
    meters: [{ key: "instances", label: "Plan instance hours", dimension: "instanceHours", unit: "instance-hour", unitQuantity: 1, sku: true }],
    caveats: ["Linux plans. Basic has no autoscale or slots; Premium v3 adds autoscale, slots and VNet integration."],
  },
  {
    id: "azure-container-apps",
    usageKind: "containers",
    meters: [
      azMeter("vcpu", "Active vCPU", "vcpuHours", "vCPU-hour", 1, {
        filter: `serviceName eq 'Azure Container Apps' and ${AZ_EASTUS}`,
        sku: "Standard",
        meter: "Standard vCPU Active Usage",
        sourceUnitQuantity: 1 / 3600,
      }, { freeQuantity: 50, freeNote: "documented monthly grant of 180,000 vCPU-seconds" }),
      azMeter("memory", "Active memory", "memoryGbHours", "GiB-hour", 1, {
        filter: `serviceName eq 'Azure Container Apps' and ${AZ_EASTUS}`,
        sku: "Standard",
        meter: "Standard Memory Active Usage",
        sourceUnitQuantity: 1 / 3600,
      }, { freeQuantity: 100, freeNote: "documented monthly grant of 360,000 GiB-seconds" }),
      azMeter("requests", "Requests", "requests", "1M requests", 1e6, {
        filter: `serviceName eq 'Azure Container Apps' and ${AZ_EASTUS}`,
        sku: "Standard",
        meter: "Standard Requests",
      }, { freeQuantity: 2, freeNote: "documented monthly grant of 2M requests" }),
    ],
    caveats: ["Consumption plan; scale-to-zero means idle apps cost nothing (idle-but-warm replicas bill a reduced rate)."],
  },
  {
    id: "azure-aks",
    usageKind: "kubernetes",
    skus: [azVmSku("B2s", "Standard_B2s", 2, 4), azVmSku("D2s_v5", "Standard_D2s_v5", 2, 8), azVmSku("D4s_v5", "Standard_D4s_v5", 4, 16)],
    skuByStrategy: { "cost-conscious": "B2s", balanced: "D2s_v5", serverless: "B2s", "scalability-focused": "D4s_v5" },
    meters: [
      azMeter("control-plane", "Standard tier cluster (uptime SLA)", "resourceHours", "cluster-hour", 1, {
        filter: `serviceName eq 'Azure Kubernetes Service' and ${AZ_EASTUS}`,
        sku: "Standard",
        meter: "Standard Uptime SLA",
      }),
      { key: "nodes", label: "Node VM hours", dimension: "instanceHours", unit: "node-hour", unitQuantity: 1, sku: true },
    ],
    caveats: ["Free tier control plane has no SLA; Standard tier priced here. Node OS disks and load balancer not included."],
  },
  {
    id: "azure-vm",
    usageKind: "instance",
    skus: [azVmSku("B1ms", "Standard_B1ms", 1, 2), azVmSku("B2s", "Standard_B2s", 2, 4), azVmSku("D2s_v5", "Standard_D2s_v5", 2, 8), azVmSku("D4s_v5", "Standard_D4s_v5", 4, 16)],
    skuByStrategy: { "cost-conscious": "B1ms", balanced: "B2s", serverless: "B1ms", "scalability-focused": "D2s_v5" },
    meters: [{ key: "instances", label: "VM hours", dimension: "instanceHours", unit: "VM-hour", unitQuantity: 1, sku: true }],
    caveats: ["Linux pay-as-you-go; managed disks and egress not included. Reservations/savings plans cut 30-60%."],
  },
  {
    id: "azure-batch",
    usageKind: "batch-vm",
    skus: [azVmSku("D2s_v5", "Standard_D2s_v5", 2, 8), azVmSku("D4s_v5", "Standard_D4s_v5", 4, 16)],
    skuByStrategy: { "cost-conscious": "D2s_v5", balanced: "D2s_v5", serverless: "D2s_v5", "scalability-focused": "D4s_v5" },
    meters: [{ key: "nodes", label: "Pool node hours (job runtime)", dimension: "instanceHours", unit: "node-hour", unitQuantity: 1, sku: true }],
    caveats: ["Azure Batch itself is free; cost is the VM pool while jobs run (auto-scale pool to zero between runs)."],
  },
  {
    id: "azure-static-web-apps",
    usageKind: "web-hosting",
    meters: [
      azMeter("plan", "Standard plan", "monthlyUnits", "app-month", 1, {
        filter: "serviceName eq 'Azure App Service' and armRegionName eq 'eastus2' and priceType eq 'Consumption' and productName eq 'Static Web Apps'",
        sku: "Standard",
        meter: "Standard App",
      }),
      azMeter("transfer", "Bandwidth over 100 GB", "transferGb", "GB", 1, {
        filter: "serviceName eq 'Azure App Service' and armRegionName eq 'eastus2' and priceType eq 'Consumption' and productName eq 'Static Web Apps'",
        sku: "Standard",
        meter: "Standard Bandwidth Usage",
      }),
    ],
    caveats: ["The Free plan ($0) suits hobby sites without SLA or custom auth providers."],
  },

  // ---------- network / edge ----------
  {
    id: "azure-api-management",
    usageKind: "api-gateway",
    meters: [
      azMeter("calls", "Consumption tier calls", "requests", "10K calls", 1e4, {
        filter: `serviceName eq 'API Management' and ${AZ_EASTUS}`,
        sku: "Consumption",
        meter: "Consumption Calls",
      }),
    ],
    caveats: ["Consumption tier (first 1M calls free). Basic v2 is ~$150/month for VNet-free dedicated capacity."],
  },
  {
    id: "azure-front-door",
    usageKind: "cdn",
    meters: [
      azMeter("base", "Standard tier base fee", "monthlyUnits", "profile-month", 1, {
        filter: "serviceName eq 'Azure Front Door Service' and priceType eq 'Consumption' and location eq 'Zone 1'",
        product: "Azure Front Door",
        sku: "Standard",
        meter: "Standard Base Fees",
      }),
      azMeter("transfer", "Data transfer out (Zone 1)", "transferGb", "GB", 1, {
        filter: "serviceName eq 'Azure Front Door Service' and priceType eq 'Consumption' and location eq 'Zone 1'",
        product: "Azure Front Door",
        sku: "Standard",
        meter: "Standard Data Transfer Out",
      }),
      azMeter("requests", "Requests (Zone 1)", "requests", "10K requests", 1e4, {
        filter: "serviceName eq 'Azure Front Door Service' and priceType eq 'Consumption' and location eq 'Zone 1'",
        product: "Azure Front Door",
        sku: "Standard",
        meter: "Standard Requests",
      }),
    ],
    caveats: ["Premium tier ($330/month base) adds managed WAF rules and Private Link origins."],
  },
  {
    id: "azure-application-gateway",
    usageKind: "load-balancer",
    meters: [
      azMeter("fixed", "Standard v2 gateway hours", "resourceHours", "gateway-hour", 1, {
        filter: `productName eq 'Application Gateway Standard v2' and ${AZ_EASTUS}`,
        sku: "Standard",
        meter: "Standard Fixed Cost",
      }),
      azMeter("capacity", "Capacity unit hours", "capacityUnitHours", "CU-hour", 1, {
        filter: `productName eq 'Application Gateway Standard v2' and ${AZ_EASTUS}`,
        sku: "Standard",
        meter: "Standard Capacity Units",
      }),
    ],
    caveats: ["WAF_v2 SKU costs more; Basic v2 is a cheaper option for small workloads."],
  },
  {
    id: "azure-dns",
    usageKind: "dns",
    meters: [
      azMeter("zones", "Public DNS zones", "monthlyUnits", "zone-month", 1, {
        filter: "serviceName eq 'Azure DNS' and priceType eq 'Consumption' and location eq 'Zone 1'",
        meter: "Public Zone",
      }),
      azMeter("queries", "Public queries", "dnsQueries", "1M queries", 1e6, {
        filter: "serviceName eq 'Azure DNS' and priceType eq 'Consumption' and location eq 'Zone 1'",
        meter: "Public Queries",
      }),
    ],
    caveats: [],
  },
  {
    id: "azure-nat-gateway",
    usageKind: "nat",
    meters: [
      azMeter("hours", "NAT gateway hours", "resourceHours", "gateway-hour", 1, {
        filter: "productName eq 'NAT Gateway' and priceType eq 'Consumption' and armRegionName eq 'Global'",
        sku: "Standard",
        meter: "Standard Gateway",
      }),
      azMeter("processed", "Data processed", "processedGb", "GB", 1, {
        filter: "productName eq 'NAT Gateway' and priceType eq 'Consumption' and armRegionName eq 'Global'",
        sku: "Standard",
        meter: "Standard Data Processed",
      }),
    ],
    caveats: [],
  },
  {
    id: "azure-signalr",
    usageKind: "realtime",
    meters: [
      azMeter("units", "Standard units", "monthlyUnits", "unit-month", 1, {
        filter: `serviceName eq 'SignalR' and ${AZ_EASTUS}`,
        sku: "Standard",
        meter: "Standard Unit",
        sourceUnitQuantity: 1 / 30.4167,
      }),
      azMeter("messages", "Messages beyond the included 1M/unit/day", "messages", "1M messages", 1e6, {
        filter: `serviceName eq 'SignalR' and ${AZ_EASTUS}`,
        sku: "Standard",
        meter: "Standard Message",
      }, { freeQuantity: 30.4, freeNote: "1M messages per unit per day included" }),
    ],
    caveats: ["1 unit = 1,000 concurrent connections."],
  },

  // ---------- integration ----------
  {
    id: "azure-service-bus",
    usageKind: "queue",
    meters: [
      azMeter("base", "Standard namespace base charge", "monthlyUnits", "namespace-month", 1, {
        filter: `serviceName eq 'Service Bus' and ${AZ_EASTUS}`,
        sku: "Standard",
        meter: "Standard Base Unit",
        unitOfMeasure: "1/Month",
      }),
      azMeter("operations", "Messaging operations", "requests", "1M operations", 1e6, {
        filter: `serviceName eq 'Service Bus' and ${AZ_EASTUS}`,
        sku: "Standard",
        meter: "Standard Messaging Operations",
      }),
    ],
    caveats: ["Standard tier (topics, sessions, dead-lettering); first 13M operations included. Basic tier lacks topics."],
  },
  {
    id: "azure-storage-queues",
    usageKind: "queue",
    meters: [
      azMeter("operations", "Queue operations (Class 1)", "requests", "10K operations", 1e4, {
        filter: `serviceName eq 'Storage' and ${AZ_EASTUS} and productName eq 'Queues v2'`,
        sku: "Standard LRS",
        meter: "LRS Class 1 Operations",
      }),
      azMeter("storage", "Queue data stored", "storageGb", "GB-month", 1, {
        filter: `serviceName eq 'Storage' and ${AZ_EASTUS} and productName eq 'Queues v2'`,
        sku: "Standard LRS",
        meter: "LRS Data Stored",
      }),
    ],
    caveats: ["64 KB messages, 7-day max TTL by default; no topics, sessions or built-in dead-letter queue."],
  },
  {
    id: "azure-event-grid",
    usageKind: "events",
    meters: [
      azMeter("operations", "Event operations", "events", "1M operations", 1e6, {
        filter: `serviceName eq 'Event Grid' and ${AZ_EASTUS}`,
        sku: "Standard",
        meter: "Standard Operations",
        sourceUnitQuantity: 1e5,
      }),
    ],
    caveats: ["Basic tier: first 100K operations free each month."],
  },
  {
    id: "azure-event-hubs",
    usageKind: "stream",
    meters: [
      azMeter("throughput", "Standard throughput units", "resourceHours", "TU-hour", 1, {
        filter: `serviceName eq 'Event Hubs' and ${AZ_EASTUS}`,
        sku: "Standard",
        meter: "Standard Throughput Unit",
      }),
      azMeter("ingress", "Ingress events (64 KB)", "events", "1M events", 1e6, {
        filter: `serviceName eq 'Event Hubs' and ${AZ_EASTUS}`,
        sku: "Standard",
        meter: "Standard Ingress Events",
      }),
    ],
    caveats: ["1 TU = 1 MB/s ingress; Kafka protocol supported on Standard+."],
  },
  {
    id: "azure-logic-apps",
    usageKind: "workflow",
    meters: [
      azMeter("actions", "Built-in actions", "stateTransitions", "1K actions", 1e3, {
        filter: `serviceName eq 'Logic Apps' and ${AZ_EASTUS}`,
        sku: "Consumption",
        meter: "Consumption Built-in Actions",
      }),
      azMeter("connectors", "Standard connector calls", "connectorCalls", "1K calls", 1e3, {
        filter: `serviceName eq 'Logic Apps' and ${AZ_EASTUS}`,
        sku: "Consumption",
        meter: "Consumption Standard Connector Actions",
      }),
    ],
    caveats: ["Consumption plan; enterprise connectors (SAP, etc.) are $0.001 per call."],
  },
  {
    id: "azure-data-factory",
    usageKind: "etl",
    meters: [
      azMeter("activity-runs", "Orchestration activity runs", "activityRuns", "1K runs", 1e3, {
        filter: `serviceName eq 'Azure Data Factory v2' and ${AZ_EASTUS}`,
        sku: "Cloud",
        meter: "Cloud Orchestration Activity Run",
      }),
      azMeter("diu", "Copy activity data movement", "capacityUnitHours", "DIU-hour", 1, {
        filter: `serviceName eq 'Azure Data Factory v2' and ${AZ_EASTUS}`,
        sku: "Cloud",
        meter: "Cloud Data Movement",
      }),
      azMeter("data-flow", "Mapping data flow (General Purpose) vCore-hours", "vcoreHours", "vCore-hour", 1, {
        filter: `serviceName eq 'Azure Data Factory v2' and ${AZ_EASTUS}`,
        product: "Azure Data Factory v2 Data Flow - General Purpose",
        sku: "vCore",
        meter: "vCore",
      }),
    ],
    caveats: ["Mapping data flows run on managed Spark clusters (minimum 8 vCores) billed per vCore-hour including cluster start-up time."],
  },

  // ---------- data ----------
  {
    id: "azure-sql-database",
    usageKind: "serverless-sql",
    meters: [
      azMeter("vcore", "General Purpose serverless vCore-hours", "capacityUnitHours", "vCore-hour", 1, {
        filter: `serviceName eq 'SQL Database' and ${AZ_EASTUS} and productName eq 'SQL Database General Purpose - Serverless - Compute Gen5'`,
        sku: "1 vCore",
        meter: "vCore",
      }),
      azMeter("storage", "Data storage", "storageGb", "GB-month", 1, {
        filter: `serviceName eq 'SQL Database' and ${AZ_EASTUS} and productName eq 'SQL Database Single/Elastic Pool General Purpose - Storage'`,
        sku: "General Purpose",
        meter: "General Purpose Data Stored",
      }),
    ],
    caveats: ["Billed per second of vCores used (0.5 vCore minimum while active); auto-pauses when idle."],
  },
  {
    id: "azure-postgresql-flex",
    usageKind: "database-instance",
    skus: [
      { name: "B1ms", vcpu: 1, memoryGb: 2, azure: { filter: `serviceName eq 'Azure Database for PostgreSQL' and ${AZ_EASTUS} and productName eq 'Azure Database for PostgreSQL Flexible Server Burstable BS Series Compute'`, meter: "B1MS" } },
      { name: "B2s", vcpu: 2, memoryGb: 4, azure: { filter: `serviceName eq 'Azure Database for PostgreSQL' and ${AZ_EASTUS} and productName eq 'Azure Database for PostgreSQL Flexible Server Burstable BS Series Compute'`, meter: "B2S" } },
      { name: "D2ds_v5", vcpu: 2, memoryGb: 8, azure: { filter: `serviceName eq 'Azure Database for PostgreSQL' and ${AZ_EASTUS} and productName eq 'Azure Database for PostgreSQL Flexible Server General Purpose Ddsv5 Series Compute'`, sku: "2 vCore", meter: "vCore" } },
    ],
    skuByStrategy: { "cost-conscious": "B1ms", balanced: "B2s", serverless: "B1ms", "scalability-focused": "D2ds_v5" },
    meters: [
      { key: "instance", label: "Server compute hours", dimension: "instanceHours", unit: "server-hour", unitQuantity: 1, sku: true },
      azMeter("storage", "Storage", "storageGb", "GB-month", 1, {
        filter: `serviceName eq 'Azure Database for PostgreSQL' and ${AZ_EASTUS} and productName eq 'Azure Database for PostgreSQL Flex Server Storage'`,
        meter: "Storage Data Stored",
      }),
    ],
    caveats: ["Zone-redundant HA doubles compute and storage. Burstable SKUs are not for sustained CPU."],
  },
  {
    id: "azure-mysql-flex",
    usageKind: "database-instance",
    skus: [
      { name: "B1ms", vcpu: 1, memoryGb: 2, azure: { filter: `serviceName eq 'Azure Database for MySQL' and ${AZ_EASTUS} and productName eq 'Azure Database for MySQL Flexible Server Burstable BS Series Compute'`, meter: "B1MS" } },
      { name: "B2s", vcpu: 2, memoryGb: 4, azure: { filter: `serviceName eq 'Azure Database for MySQL' and ${AZ_EASTUS} and productName eq 'Azure Database for MySQL Flexible Server Burstable BS Series Compute'`, meter: "B2S" } },
    ],
    skuByStrategy: { "cost-conscious": "B1ms", balanced: "B2s", serverless: "B1ms", "scalability-focused": "B2s" },
    meters: [
      { key: "instance", label: "Server compute hours", dimension: "instanceHours", unit: "server-hour", unitQuantity: 1, sku: true },
      azMeter("storage", "Storage", "storageGb", "GB-month", 1, {
        filter: `serviceName eq 'Azure Database for MySQL' and ${AZ_EASTUS} and productName eq 'Azure Database for MySQL Flexible Server Storage'`,
        meter: "Storage Data Stored",
      }),
    ],
    caveats: ["Zone-redundant HA doubles compute and storage."],
  },
  {
    id: "azure-cosmos-db",
    usageKind: "nosql-requests",
    meters: [
      azMeter("ru", "Serverless request units", "requestUnits", "1M RU", 1e6, {
        filter: `serviceName eq 'Azure Cosmos DB' and ${AZ_EASTUS}`,
        product: "Azure Cosmos DB serverless",
        meter: "1M RUs",
      }),
      azMeter("storage", "Transactional storage", "storageGb", "GB-month", 1, {
        filter: `serviceName eq 'Azure Cosmos DB' and ${AZ_EASTUS}`,
        product: "Azure Cosmos DB",
        sku: "RUs",
        meter: "Data Stored",
      }),
    ],
    caveats: ["Serverless capacity mode (single region, 1 TB max). Provisioned throughput suits steady traffic."],
  },
  {
    id: "azure-redis-cache",
    usageKind: "cache-instance",
    skus: [
      { name: "Basic C0", vcpu: 0, memoryGb: 0.25, azure: { filter: `serviceName eq 'Redis Cache' and ${AZ_EASTUS} and productName eq 'Azure Redis Cache Basic'`, meter: "C0 Cache" } },
      { name: "Standard C0", vcpu: 0, memoryGb: 0.25, azure: { filter: `serviceName eq 'Redis Cache' and ${AZ_EASTUS} and productName eq 'Azure Redis Cache Standard'`, meter: "C0 Cache" } },
      { name: "Standard C1", vcpu: 1, memoryGb: 1, azure: { filter: `serviceName eq 'Redis Cache' and ${AZ_EASTUS} and productName eq 'Azure Redis Cache Standard'`, meter: "C1 Cache" } },
    ],
    skuByStrategy: { "cost-conscious": "Basic C0", balanced: "Standard C0", serverless: "Basic C0", "scalability-focused": "Standard C1" },
    meters: [{ key: "cache", label: "Cache hours", dimension: "instanceHours", unit: "cache-hour", unitQuantity: 1, sku: true }],
    caveats: ["Basic has no replica/SLA; Standard includes a replica. Azure Cache for Redis is being retired in favour of Azure Managed Redis."],
  },
  {
    id: "azure-ai-search",
    usageKind: "search-instance",
    skus: [
      { name: "Basic", vcpu: 0, memoryGb: 0, azure: { filter: `serviceName eq 'Azure Cognitive Search' and ${AZ_EASTUS}`, sku: "Basic", meter: "Basic Unit" } },
      { name: "S1", vcpu: 0, memoryGb: 0, azure: { filter: `serviceName eq 'Azure Cognitive Search' and ${AZ_EASTUS}`, sku: "Standard S1", meter: "Standard S1 Unit" } },
    ],
    skuByStrategy: { "cost-conscious": "Basic", balanced: "Basic", serverless: "Basic", "scalability-focused": "S1" },
    meters: [{ key: "units", label: "Search unit hours", dimension: "instanceHours", unit: "SU-hour", unitQuantity: 1, sku: true }],
    caveats: ["Basic: 15 GB index storage per partition; semantic ranker billed separately."],
  },
  {
    id: "azure-synapse-serverless",
    usageKind: "query-scan",
    meters: [
      azMeter("processed", "Serverless SQL data processed", "dataScannedTb", "TB processed", 1, {
        filter: `serviceName eq 'Azure Synapse Analytics' and ${AZ_EASTUS}`,
        meter: "Standard Data Processed",
      }),
    ],
    caveats: ["10 MB minimum per query; Parquet/partitioning reduce processed data."],
  },
  {
    id: "azure-synapse-dedicated",
    usageKind: "warehouse-provisioned",
    skus: ["DW100c", "DW200c", "DW300c", "DW500c"].map((name) => ({
      name,
      azure: {
        filter: `serviceName eq 'Azure Synapse Analytics' and ${AZ_EASTUS}`,
        product: "Azure Synapse Analytics Dedicated SQL Pool",
        sku: name,
        meter: "100 DWUs",
      },
    })),
    skuByStrategy: { "cost-conscious": "DW100c", serverless: "DW100c", balanced: "DW200c", "scalability-focused": "DW300c" },
    meters: [
      { key: "compute", label: "Dedicated SQL pool compute hours (while resumed)", dimension: "instanceHours", unit: "pool-hour", unitQuantity: 1, sku: true },
      azMeter("storage", "Provisioned SQL storage", "storageGb", "TB-month", 1024, {
        filter: `serviceName eq 'Azure Synapse Analytics' and ${AZ_EASTUS}`,
        product: "Azure Synapse Analytics SQL Provisioned Storage",
        sku: "Standard",
        meter: "Standard Data Stored",
        sourceUnitQuantity: 1024,
      }),
    ],
    caveats: ["Compute bills per hour while the pool is resumed; pausing outside business hours stops compute (storage still bills)."],
  },
  {
    id: "azure-databricks",
    usageKind: "spark",
    meters: [
      azMeter("dbu", "Serverless jobs compute DBUs (compute included)", "capacityUnitHours", "DBU-hour", 1, {
        filter: `serviceName eq 'Azure Databricks' and ${AZ_EASTUS}`,
        sku: "Premium Automated Serverless Compute",
        meter: "Premium Automated Serverless Compute DBU",
      }),
    ],
    caveats: ["Serverless jobs compute bundles the VM cost into the DBU rate."],
  },
  {
    id: "azure-stream-analytics",
    usageKind: "stream-processing",
    meters: [
      azMeter("su", "Streaming unit hours", "resourceHours", "SU-hour", 1, {
        filter: `serviceName eq 'Stream Analytics' and ${AZ_EASTUS}`,
        sku: "Standard",
        meter: "Standard Streaming Unit",
      }),
    ],
    caveats: ["Jobs bill continuously while running (minimum 1 SU, V2 allows 1/3 SU)."],
  },

  // ---------- storage ----------
  {
    id: "azure-blob-storage",
    usageKind: "object-storage",
    meters: [
      azMeter("storage", "Hot LRS storage", "storageGb", "GB-month", 1, {
        filter: `serviceName eq 'Storage' and ${AZ_EASTUS} and productName eq 'Blob Storage'`,
        sku: "Hot LRS",
        meter: "Hot LRS Data Stored",
      }),
      azMeter("writes", "Write operations", "writeRequests", "10K operations", 1e4, {
        filter: `serviceName eq 'Storage' and ${AZ_EASTUS} and productName eq 'Blob Storage'`,
        sku: "Hot LRS",
        meter: "Hot LRS Write Operations",
      }),
      azMeter("reads", "Read operations", "readRequests", "10K operations", 1e4, {
        filter: `serviceName eq 'Storage' and ${AZ_EASTUS} and productName eq 'Blob Storage'`,
        sku: "Hot LRS",
        meter: "Hot Read Operations",
      }),
      azMeter("cool-storage", "Cool LRS storage (lifecycle cool tier)", "coolStorageGb", "GB-month", 1, {
        filter: `serviceName eq 'Storage' and ${AZ_EASTUS} and productName eq 'Blob Storage'`,
        sku: "Cool LRS",
        meter: "Cool LRS Data Stored",
      }),
      azMeter("cold-storage", "Cold LRS storage (lifecycle cold tier)", "coldStorageGb", "GB-month", 1, {
        filter: `serviceName eq 'Storage' and ${AZ_EASTUS} and productName eq 'Blob Storage'`,
        sku: "Cold LRS",
        meter: "Cold LRS Data Stored",
      }),
      azMeter("cool-transitions", "Tier changes to Cool (write operations)", "coolTransitionRequests", "10K operations", 1e4, {
        filter: `serviceName eq 'Storage' and ${AZ_EASTUS} and productName eq 'Blob Storage'`,
        sku: "Cool LRS",
        meter: "Cool LRS Write Operations",
      }),
      azMeter("cold-transitions", "Tier changes to Cold (write operations)", "coldTransitionRequests", "10K operations", 1e4, {
        filter: `serviceName eq 'Storage' and ${AZ_EASTUS} and productName eq 'Blob Storage'`,
        sku: "Cold LRS",
        meter: "Cold LRS Write Operations",
      }),
      azMeter("cool-retrieval", "Cool data retrieval", "coolRetrievalGb", "GB", 1, {
        filter: `serviceName eq 'Storage' and ${AZ_EASTUS} and productName eq 'Blob Storage'`,
        sku: "Cool LRS",
        meter: "Cool Data Retrieval",
      }),
      azMeter("cold-retrieval", "Cold data retrieval", "coldRetrievalGb", "GB", 1, {
        filter: `serviceName eq 'Storage' and ${AZ_EASTUS} and productName eq 'Blob Storage'`,
        sku: "Cold LRS",
        meter: "Cold LRS Data Retrieval",
      }),
    ],
    caveats: [
      "Internet egress billed separately (first 100 GB/month free) unless served through Front Door.",
      "Cool has a 30-day and Cold a 90-day early-deletion minimum; lifecycle tier changes are billed as write operations of the destination tier.",
    ],
  },
  {
    id: "azure-blob-archive",
    usageKind: "archive-storage",
    meters: [
      azMeter("storage", "Archive LRS storage", "storageGb", "GB-month", 1, {
        filter: `serviceName eq 'Storage' and ${AZ_EASTUS} and productName eq 'Blob Storage'`,
        sku: "Archive LRS",
        meter: "Archive LRS Data Stored",
      }),
    ],
    caveats: ["Rehydration takes up to 15 hours; 180-day minimum storage duration."],
  },
  {
    id: "azure-files",
    usageKind: "file-storage",
    meters: [
      azMeter("storage", "Hot LRS file shares", "storageGb", "GB-month", 1, {
        filter: `serviceName eq 'Storage' and ${AZ_EASTUS} and productName eq 'Files v2'`,
        sku: "Hot LRS",
        meter: "Hot LRS Data Stored",
      }),
    ],
    caveats: ["Transaction charges are extra on the Hot tier."],
  },
  {
    id: "azure-container-registry",
    usageKind: "registry",
    meters: [
      azMeter("registry", "Basic registry", "monthlyUnits", "registry-month", 1, {
        filter: `serviceName eq 'Container Registry' and ${AZ_EASTUS}`,
        sku: "Basic",
        meter: "Basic Registry Unit",
        sourceUnitQuantity: 1 / 30.4167,
      }),
    ],
    caveats: ["Basic includes 10 GB storage."],
  },

  // ---------- AI ----------
  {
    id: "azure-openai",
    usageKind: "llm",
    meters: [
      azMeter("input", "Input tokens (gpt-4o-mini, global)", "inputTokensK", "1K tokens", 1, {
        filter: `serviceName eq 'Foundry Models' and ${AZ_EASTUS} and productName eq 'Azure OpenAI'`,
        meter: "gpt-4o-mini-0718-Inp-glbl Tokens",
        sourceUnitQuantity: 1,
      }),
      azMeter("output", "Output tokens (gpt-4o-mini, global)", "outputTokensK", "1K tokens", 1, {
        filter: `serviceName eq 'Foundry Models' and ${AZ_EASTUS} and productName eq 'Azure OpenAI'`,
        meter: "gpt-4o-mini-0718-Outp-glbl Tokens",
        sourceUnitQuantity: 1,
      }),
    ],
    caveats: ["Priced with gpt-4o-mini global deployment; larger models cost 10-30x more per token."],
  },
  {
    id: "azure-document-intelligence",
    usageKind: "document-ai",
    meters: [
      azMeter("pages", "Read model pages", "pages", "1K pages", 1e3, {
        filter: `serviceName eq 'Foundry Tools' and ${AZ_EASTUS} and productName eq 'Azure Document Intelligence'`,
        sku: "S0",
        meter: "S0 Read Pages",
      }),
    ],
    caveats: ["Read (OCR) model; prebuilt invoice/receipt models are $10 per 1K pages."],
  },
  {
    id: "azure-ai-vision",
    usageKind: "image-ai",
    meters: [
      azMeter("images", "Image Analysis transactions", "images", "1K transactions", 1e3, {
        filter: `serviceName eq 'Foundry Tools' and ${AZ_EASTUS} and productName eq 'Azure Vision'`,
        sku: "Image Analysis Group 1-1",
        meter: "Image Analysis Group 1-1 Transactions",
      }),
    ],
    caveats: [],
  },
  {
    id: "azure-ai-language",
    usageKind: "text-ai",
    meters: [
      azMeter("records", "Text records (1,000 characters)", "textRecords", "1K records", 1e3, {
        filter: `serviceName eq 'Foundry Tools' and ${AZ_EASTUS} and productName eq 'Azure Language'`,
        sku: "Standard",
        meter: "Standard Text Records",
      }),
    ],
    caveats: ["Covers sentiment, key phrases, NER and language detection."],
  },
  {
    id: "azure-ai-speech",
    usageKind: "speech-ai",
    meters: [
      azMeter("audio", "Speech-to-text (real-time)", "audioMinutes", "audio hour", 60, {
        filter: `serviceName eq 'Foundry Tools' and ${AZ_EASTUS} and productName eq 'Azure Speech'`,
        sku: "S1",
        meter: "S1 Speech To Text",
        sourceUnitQuantity: 60,
      }),
    ],
    caveats: ["Batch transcription is $0.18 per audio hour."],
  },
  {
    id: "azure-machine-learning",
    usageKind: "ml-endpoint",
    skus: [azVmSku("D2s_v5", "Standard_D2s_v5", 2, 8), azVmSku("D4s_v5", "Standard_D4s_v5", 4, 16)],
    skuByStrategy: { "cost-conscious": "D2s_v5", balanced: "D2s_v5", serverless: "D2s_v5", "scalability-focused": "D4s_v5" },
    meters: [{ key: "endpoint", label: "Managed online endpoint VM hours", dimension: "instanceHours", unit: "instance-hour", unitQuantity: 1, sku: true }],
    caveats: ["Azure ML adds no surcharge; you pay the VM. GPU SKUs cost far more."],
  },

  // ---------- identity / security ----------
  {
    id: "azure-ad-b2c",
    usageKind: "auth",
    meters: [
      azMeter("mau", "Microsoft Entra External ID monthly active users", "mau", "MAU", 1, {
        filter: "serviceName eq 'Microsoft Entra' and priceType eq 'Consumption'",
        sku: "Basic",
        meter: "Basic Monthly Active Users",
      }),
    ],
    caveats: ["First 50,000 MAU free. Azure AD B2C is closed to new customers; Entra External ID is its successor."],
  },
  {
    id: "azure-key-vault",
    usageKind: "secrets",
    meters: [
      azMeter("operations", "Secret operations", "requests", "10K operations", 1e4, {
        filter: `serviceName eq 'Key Vault' and ${AZ_EASTUS}`,
        sku: "Standard",
        meter: "Operations",
      }),
    ],
    caveats: ["Standard tier: secrets have no monthly fee; HSM-backed keys cost extra."],
  },
  {
    id: "azure-communication-email",
    usageKind: "email",
    meters: [
      azMeter("emails", "Emails sent", "emails", "1K emails", 1e3, {
        filter: `serviceName eq 'Email' and ${AZ_EASTUS}`,
        sku: "Basic",
        meter: "Basic Sent Email",
      }),
      azMeter("data", "Data transferred", "emailDataMb", "MB", 1, {
        filter: `serviceName eq 'Email' and ${AZ_EASTUS}`,
        sku: "Basic",
        meter: "Basic Data Transferred",
      }),
    ],
    caveats: [],
  },
  {
    id: "azure-notification-hubs",
    usageKind: "push",
    meters: [
      azMeter("base", "Basic namespace", "monthlyUnits", "namespace-month", 1, {
        filter: `serviceName eq 'Notification Hubs' and ${AZ_EASTUS}`,
        sku: "Basic",
        meter: "Basic Unit",
      }),
    ],
    caveats: ["Basic includes 10M pushes/month; Standard ($200/month) adds rich telemetry and scheduled push."],
  },

  // ---------- observability / IoT ----------
  {
    id: "azure-monitor",
    usageKind: "observability",
    meters: [
      azMeter("logs-ingest", "Log Analytics ingestion (Analytics logs)", "logsGb", "GB", 1, {
        filter: `serviceName eq 'Log Analytics' and ${AZ_EASTUS}`,
        sku: "Analytics Logs",
        meter: "Analytics Logs Data Ingestion",
      }),
    ],
    caveats: ["First 5 GB/month per billing account free; 31 days retention included (90 with Application Insights)."],
  },
  {
    id: "azure-iot-hub",
    usageKind: "iot",
    meters: [
      azMeter("units", "S1 hub units", "monthlyUnits", "unit-month", 1, {
        filter: `serviceName eq 'IoT Hub' and ${AZ_EASTUS}`,
        sku: "S1",
        meter: "S1 Unit",
      }),
    ],
    caveats: ["S1 includes 400,000 messages/day per unit."],
  },
];
