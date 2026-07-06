import {
  activities,
  agentActions,
  approvals,
  assignments,
  backupRuns,
  bookings,
  companies,
  companyDomains,
  emailAddresses,
  eventTypes,
  externalIdentities,
  flowSteps,
  flows,
  leadRecords,
  leads,
  people,
  taskEvents,
  tasks,
  viewDefinitions,
  xrmFieldMappings,
  xrmFieldDefinitions,
  xrmFiles,
  xrmObjectTypes,
  xrmRecordRelationships,
  xrmRecords,
  xrmRelationshipTypes,
  xrmSemanticFields,
  type Database
} from "@oxrm/db";
import {
  createXrmObjectTypeSchema,
  createXrmRelationshipTypeSchema,
  createXrmFileSchema,
  createActivitySchema,
  createAssignmentSchema,
  createLeadSchema,
  createTaskSchema,
  allowedJobActions,
  isJobWorkflowActionAllowed,
  runJobWorkflowActionSchema,
  OXRM_PRODUCT_NAME,
  OXRM_PRODUCT_SLUG,
  OXRM_PRODUCT_VERSION,
  oxrmDeploymentInfoFromEnv,
  linkXrmRecordsSchema,
  listXrmRelationshipsSchema,
  recordOutreachEventSchema,
  searchXrmRecordsSchema,
  upsertXrmFieldMappingSchema,
  updateTaskSchema,
  updateAssignmentSchema,
  updateLeadSchema,
  updateXrmObjectTypeSchema,
  upsertXrmSemanticFieldSchema,
  workspaceLayoutSchema,
  upsertXrmRecordSchema,
  type ActivityType
} from "@oxrm/shared";
import { and, asc, desc, eq, gte, ilike, inArray, isNull, lte, or, sql } from "drizzle-orm";
import { z } from "zod";

export interface ServiceContext {
  db: Database;
  backupsRequired?: boolean | undefined;
}

type Tx = Parameters<Parameters<Database["transaction"]>[0]>[0];
type LeadInput = z.infer<typeof createLeadSchema>;
type ActivityInput = z.infer<typeof createActivitySchema>;
type OutreachEventInput = z.infer<typeof recordOutreachEventSchema>;

const viewObjectTypeSchema = z
  .string()
  .min(2)
  .max(96)
  .regex(/^[a-z][a-z0-9_.-]*$/);
const viewLayoutSchema = z.enum(["table", "cards", "timeline", "board", "queue"]);
const viewOperatorSchema = z.enum(["equals", "contains", "starts_with", "is_empty", "is_not_empty", "before", "after"]);
const viewDirectionSchema = z.enum(["asc", "desc"]);
const templateKeySchema = z
  .string()
  .min(2)
  .max(96)
  .regex(/^[a-z][a-z0-9_.-]*$/);
const viewFieldSchema = z
  .string()
  .min(1)
  .max(128)
  .regex(/^[a-zA-Z0-9_.-]+$/);

const viewFilterSchema = z.object({
  field: viewFieldSchema,
  operator: viewOperatorSchema.default("contains"),
  value: z.unknown().optional()
});

const viewSortSchema = z.object({
  field: viewFieldSchema,
  direction: viewDirectionSchema.default("asc")
});

const viewDefinitionInputSchema = z.object({
  key: z
    .string()
    .min(2)
    .max(96)
    .regex(/^[a-z][a-z0-9_.-]*$/),
  name: z.string().min(1),
  description: z.string().optional(),
  objectType: viewObjectTypeSchema,
  templateKey: templateKeySchema.optional(),
  layout: viewLayoutSchema.default("table"),
  columns: z.array(viewFieldSchema).default([]),
  filters: z.array(viewFilterSchema).default([]),
  sort: z.array(viewSortSchema).default([]),
  groupBy: viewFieldSchema.optional(),
  placement: z.enum(["summary", "main", "secondary", "sidebar", "hidden"]).default("sidebar"),
  displayOrder: z.number().int().min(0).default(0),
  audience: z.enum(["default", "power", "hidden", "mcp"]).default("default"),
  visibleWhen: z.record(z.string(), z.unknown()).default({}),
  isDefault: z.boolean().default(false),
  createdByAgentId: z.string().uuid().optional()
});

const viewDefinitionUpdateSchema = viewDefinitionInputSchema
  .omit({ key: true, createdByAgentId: true })
  .partial();

const viewRunInputSchema = z.object({
  viewId: z.string().optional(),
  key: z.string().optional(),
  q: z.string().optional(),
  filters: z.array(viewFilterSchema).optional(),
  sort: z.array(viewSortSchema).optional(),
  limit: z.number().int().min(1).max(500).optional()
});

const backfillLegacyOutreachEventsSchema = z.object({
  dryRun: z.boolean().default(true),
  activityId: z.string().uuid().optional(),
  leadId: z.string().uuid().optional(),
  channel: z.enum(["linkedin", "salesnav", "email", "scheduler", "manual"]).default("linkedin"),
  limit: z.number().int().min(1).max(500).default(50),
  createTasks: z.boolean().default(true),
  overwriteConfirmedBody: z.boolean().default(false)
});

const outreachClaimSchema = z.object({
  campaign: z.string().min(1).optional(),
  channel: z
    .enum(["connection_request", "native_linkedin", "salesnav_inmail", "salesnav_reply"])
    .default("connection_request"),
  statuses: z.array(z.string().min(1)).min(1).max(10).default(["selected", "planned_connect"]),
  limit: z.number().int().min(1).max(50).default(1),
  operator: z.string().min(1).max(128).default("codex"),
  runId: z.string().min(1).max(128).optional(),
  weeklyCap: z.number().int().min(0).max(500).default(100),
  dailyCap: z.number().int().min(0).max(500).optional()
});

const jobSearchSetupSourceSchema = z.object({
  title: z.string().min(1),
  channel: z.enum(["job_board", "career_page", "email", "referral", "manual", "browser", "csv", "api"]).default("manual"),
  sourceUrl: z.string().optional(),
  cadence: z.string().default("manual"),
  importInstructions: z.string().optional(),
  privacyNotes: z.string().optional()
});

const jobSearchSetupProfileSchema = z
  .object({
    title: z.string().min(1).default("Default job-search profile"),
    targetRoles: z.array(z.string()).default([]),
    targetLocations: z.array(z.string()).default([]),
    workMode: z.string().default("remote_or_hybrid"),
    seniority: z.string().default("senior"),
    mustHave: z.array(z.string()).default([]),
    niceToHave: z.array(z.string()).default([]),
    exclusions: z.array(z.string()).default([]),
    preferredApplicationChannels: z.array(z.string()).default(["warm_referral_first", "company_careers", "platform_then_recruiter_email"]),
    fitThreshold: z.number().int().min(0).max(100).default(75),
    pushableThreshold: z.number().int().min(0).max(100).default(85),
    agentInstructions: z.string().optional(),
    humanInstructions: z.string().optional()
  })
  .default({
    title: "Default job-search profile",
    targetRoles: [],
    targetLocations: [],
    workMode: "remote_or_hybrid",
    seniority: "senior",
    mustHave: [],
    niceToHave: [],
    exclusions: [],
    preferredApplicationChannels: ["warm_referral_first", "company_careers", "platform_then_recruiter_email"],
    fitThreshold: 75,
    pushableThreshold: 85
  });

const jobSearchSetupActionSchema = z.object({
  actionKey: z.string().min(1),
  title: z.string().optional(),
  instructions: z.string().optional(),
  requiredContext: z.array(z.string()).optional(),
  outputContract: z.array(z.string()).optional(),
  writesTo: z.array(z.string()).optional(),
  approvalPolicy: z.string().optional(),
  status: z.string().optional(),
  customized: z.boolean().optional()
});

const jobSearchSetupSchema = z.object({
  profile: jobSearchSetupProfileSchema,
  sources: z.array(jobSearchSetupSourceSchema).default([]),
  cvStrategy: z
    .object({
      mode: z.enum(["master", "master_plus_variants", "role_specific", "manual"]).default("master"),
      baseCvPath: z.string().optional(),
      variantPolicy: z.string().optional(),
      editorInstructions: z.string().optional()
    })
    .default({ mode: "master" }),
  coverLetterStrategy: z
    .object({
      mode: z.enum(["never", "high_fit_only", "every_application", "manual"]).default("high_fit_only"),
      threshold: z.number().int().min(0).max(100).default(75),
      templatePath: z.string().optional(),
      editorInstructions: z.string().optional()
    })
    .default({ mode: "high_fit_only", threshold: 75 }),
  fitRubric: z
    .object({
      mode: z.enum(["manual", "llm_assisted", "automatic_suggestion"]).default("llm_assisted"),
      threshold: z.number().int().min(0).max(100).default(75),
      mustHave: z.array(z.string()).default([]),
      niceToHave: z.array(z.string()).default([]),
      exclusions: z.array(z.string()).default([]),
      instructions: z.string().optional()
    })
    .default({ mode: "llm_assisted", threshold: 75, mustHave: [], niceToHave: [], exclusions: [] }),
  automationPolicy: z
    .object({
      level: z.enum(["manual", "suggest_only", "draft_documents", "import_and_score"]).default("suggest_only"),
      approvalRequired: z.boolean().default(true),
      allowedActions: z.array(z.string()).default(["import_jobs", "score_fit", "draft_cv", "draft_cover_letter", "create_tasks"])
    })
    .default({
      level: "suggest_only",
      approvalRequired: true,
      allowedActions: ["import_jobs", "score_fit", "draft_cv", "draft_cover_letter", "create_tasks"]
    }),
  schedule: z
    .object({
      importCadence: z.string().default("daily 08:30"),
      reviewCadence: z.string().default("daily 16:00"),
      timezone: z.string().default("local")
    })
    .default({ importCadence: "daily 08:30", reviewCadence: "daily 16:00", timezone: "local" }),
  notificationPolicy: z
    .object({
      channels: z.array(z.string()).default(["in_app"]),
      digestCadence: z.string().default("daily"),
      instructions: z.string().optional()
    })
    .default({ channels: ["in_app"], digestCadence: "daily" }),
  actions: z.array(jobSearchSetupActionSchema).default([]),
  notes: z.string().optional()
});

const jobSearchSourceInboxListSchema = z.object({
  query: z.string().optional(),
  status: z.string().optional(),
  limit: z.number().int().min(1).max(500).default(100)
});

const jobSearchRawSignalSchema = z.object({
  externalKey: z.string().optional(),
  title: z.string().optional(),
  sourceTitle: z.string().default("Manual source"),
  sourceKind: z.string().default("manual"),
  sourceUrl: z.string().optional(),
  receivedAt: z.string().datetime().optional(),
  status: z.string().default("new"),
  company: z.string().optional(),
  role: z.string().optional(),
  location: z.string().optional(),
  postingUrl: z.string().optional(),
  rawText: z.string().optional(),
  extractionStatus: z.string().default("manual"),
  dedupeStatus: z.string().default("unchecked"),
  agentNotes: z.string().optional(),
  metadata: z.record(z.string(), z.unknown()).optional()
});

const jobSearchPromoteSignalSchema = z.object({
  signalId: z.string().uuid(),
  jobId: z.string().uuid().optional(),
  createJob: z.boolean().default(true),
  fields: z.record(z.string(), z.unknown()).default({}),
  status: z.string().default("open")
});

const jobSearchDuplicateCheckSchema = z.object({
  jobId: z.string().uuid().optional(),
  title: z.string().optional(),
  company: z.string().optional(),
  location: z.string().optional(),
  url: z.string().optional(),
  dedupeKey: z.string().optional(),
  limit: z.number().int().min(1).max(100).default(20)
});

const jobSearchChannelSchema = z.object({
  jobId: z.string().uuid().optional(),
  applicationId: z.string().uuid().optional(),
  contactEmail: z.string().optional(),
  platform: z.string().optional(),
  source: z.string().optional(),
  quickApplyAvailable: z.boolean().optional(),
  platformApplyAvailable: z.boolean().optional(),
  directEmailAvailable: z.boolean().optional()
});

const jobSearchApplicationPacketSchema = z.object({
  applicationId: z.string().uuid().optional(),
  jobId: z.string().uuid().optional(),
  fitId: z.string().uuid().optional(),
  cvVersionId: z.string().uuid().optional(),
  coverLetterId: z.string().uuid().optional(),
  targetContactId: z.string().uuid().optional(),
  title: z.string().optional(),
  company: z.string().optional(),
  role: z.string().optional(),
  channel: z.string().optional(),
  status: z.string().default("draft"),
  approvalStatus: z.string().default("needs_human_review"),
  packetSummary: z.string().optional(),
  humanReviewNotes: z.string().optional(),
  fileRefs: z.array(z.string()).default([]),
  metadata: z.record(z.string(), z.unknown()).optional()
});

const jobSearchApplicationLedgerSchema = z.object({
  applicationId: z.string().uuid(),
  limit: z.number().int().min(1).max(200).default(100)
});

const jobSearchApplicationEventSchema = z.object({
  applicationId: z.string().uuid(),
  type: z
    .enum([
      "connection_request_sent",
      "connection_request_received",
      "connection_sent",
      "connection_accepted",
      "message_sent",
      "message_received",
      "inmail_sent",
      "email_sent",
      "email_received",
      "follow_up_due",
      "booking_created",
      "meeting_booked",
      "not_interested",
      "converted",
      "manual_note"
    ])
    .default("manual_note"),
  channel: z.enum(["linkedin", "salesnav", "email", "scheduler", "manual"]).default("manual"),
  direction: z.enum(["outbound", "inbound", "internal"]).default("internal"),
  subject: z.string().optional(),
  body: z.string().optional(),
  externalUrl: z.string().url().optional(),
  externalReference: z.string().optional(),
  humanConfirmed: z.boolean().default(false),
  confirmationSource: z.string().optional(),
  proof: z.string().optional(),
  occurredAt: z.string().datetime().optional(),
  idempotencyKey: z.string().optional(),
  metadata: z.record(z.string(), z.unknown()).optional()
});

const jobSearchActionQueueSchema = z.object({
  status: z.string().optional(),
  limit: z.number().int().min(1).max(200).default(100)
});

const jobSearchActionProposalSchema = z.object({
  title: z.string().min(1),
  targetViewKey: z.string().optional(),
  targetObjectType: z.string().optional(),
  targetRecordId: z.string().optional(),
  targetRecord: z.string().optional(),
  actionKind: z.string().min(1),
  safetyClass: z.string().default("human_decision_required"),
  priority: z.number().int().min(0).max(10).default(1),
  confidence: z.number().int().min(0).max(100).default(50),
  recommendedAction: z.string().min(1),
  reason: z.string().optional(),
  evidence: z.string().optional(),
  draftOutput: z.string().optional(),
  approvalRequired: z.boolean().default(true),
  approvalReason: z.string().optional(),
  createdByAgent: z.string().default("agent"),
  runId: z.string().optional(),
  auditRef: z.string().optional(),
  dueAt: z.string().datetime().optional(),
  metadata: z.record(z.string(), z.unknown()).optional()
});

const jobSearchActionDecisionSchema = z.object({
  actionId: z.string().uuid(),
  decidedBy: z.string().default("human"),
  decisionReason: z.string().optional()
});

const jobSearchActionLocalRunSchema = z.object({
  actionId: z.string().uuid(),
  mode: z.enum(["dry_run", "draft_only", "local_only"]).default("draft_only"),
  outputSummary: z.string().optional(),
  outputSnapshot: z.record(z.string(), z.unknown()).default({}),
  operator: z.string().default("agent"),
  auditRef: z.string().optional()
});

const jobSearchActionResultSchema = z.object({
  actionId: z.string().uuid(),
  status: z.enum(["completed", "failed", "skipped"]).default("completed"),
  resultType: z.enum(["local_only", "draft_created", "external_send", "external_upload", "external_apply", "external_message"]).default("local_only"),
  outputSummary: z.string().optional(),
  outputSnapshot: z.record(z.string(), z.unknown()).default({}),
  error: z.string().optional(),
  externalEffectDeclared: z.boolean().default(false),
  humanConfirmed: z.boolean().default(false),
  proof: z.string().optional(),
  externalReference: z.string().optional(),
  externalUrl: z.string().url().optional(),
  recordedBy: z.string().default("human"),
  auditRef: z.string().optional()
});

type ViewObjectType = z.infer<typeof viewObjectTypeSchema>;
type ViewFilter = z.infer<typeof viewFilterSchema>;
type ViewSort = z.infer<typeof viewSortSchema>;
type JobSearchSetup = z.infer<typeof jobSearchSetupSchema>;
export type SetupSeverity = "blocking" | "warning" | "suggestion";
export type SetupOwner = "human" | "agent" | "system";

export interface JobSearchSetupTodo {
  key: string;
  category: string;
  severity: SetupSeverity;
  owner: SetupOwner;
  status: "open";
  title: string;
  why: string;
  suggestedAction: string;
  agentInstruction: string;
}

export interface JobSearchSetupWarning {
  key: string;
  category: string;
  severity: "warning";
  message: string;
  suggestedAction: string;
}

const legacyViewObjectTypes = ["lead", "person", "company", "task", "event"] as const;
type LegacyViewObjectType = (typeof legacyViewObjectTypes)[number];

const legacyViewFields: Record<LegacyViewObjectType, string[]> = {
  lead: [
    "id",
    "fullName",
    "company",
    "title",
    "linkedinUrl",
    "salesnavUrl",
    "email",
    "phone",
    "location",
    "source",
    "notes",
    "createdAt",
    "updatedAt"
  ],
  person: ["id", "fullName", "title", "location", "source", "createdAt", "updatedAt"],
  company: ["id", "name", "website", "primaryDomain", "industry", "size", "location", "source", "createdAt", "updatedAt"],
  task: ["id", "title", "description", "type", "status", "priority", "dueAt", "lead.fullName", "createdAt", "updatedAt"],
  event: [
    "id",
    "type",
    "channel",
    "direction",
    "subject",
    "body",
    "lead.fullName",
    "task.title",
    "occurredAt",
    "createdAt"
  ]
};

const legacyDefaultViewColumns: Record<LegacyViewObjectType, string[]> = {
  lead: ["fullName", "company", "title", "status", "nextAction"],
  person: ["fullName", "title", "location", "updatedAt"],
  company: ["name", "primaryDomain", "industry", "updatedAt"],
  task: ["title", "status", "type", "dueAt", "lead.fullName"],
  event: ["subject", "type", "channel", "lead.fullName", "occurredAt"]
};

const xrmCoreViewFields = new Set([
  "id",
  "objectType",
  "displayName",
  "externalKey",
  "status",
  "source",
  "createdAt",
  "updatedAt",
  "taskCount",
  "eventCount",
  "relationshipCount",
  "sourceRelationshipCount",
  "targetRelationshipCount",
  "relationshipSummary"
]);
const xrmDefaultViewColumns = ["displayName", "status", "source", "updatedAt"];

const uuidPattern = /^[0-9a-f]{8}-[0-9a-f]{4}-[1-5][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;

function compactText(value: string | undefined) {
  const compacted = value?.trim().replace(/\s+/g, " ");
  return compacted || undefined;
}

function normalizeName(value: string | undefined) {
  return compactText(value)?.toLowerCase();
}

function normalizeEmail(value: string | undefined) {
  return compactText(value)?.toLowerCase();
}

function labelFromKey(value: string) {
  return value
    .replace(/[_.-]+/g, " ")
    .replace(/\b\w/g, (letter) => letter.toUpperCase());
}

function emailDomain(email: string | undefined) {
  const normalized = normalizeEmail(email);
  const at = normalized?.lastIndexOf("@") ?? -1;
  return at > 0 ? normalized?.slice(at + 1) : undefined;
}

function normalizeViewConfig(input: z.infer<typeof viewDefinitionInputSchema>) {
  const columns = input.columns.length > 0 ? input.columns : defaultViewColumns(input.objectType);
  validateViewFields(input.objectType, columns);
  validateViewFields(
    input.objectType,
    input.filters.map((filter) => filter.field)
  );
  validateViewFields(
    input.objectType,
    input.sort.map((sort) => sort.field)
  );

  return {
    ...input,
    columns
  };
}

function normalizeViewPatch(existingObjectType: ViewObjectType, input: z.infer<typeof viewDefinitionUpdateSchema>) {
  const objectType = input.objectType ?? existingObjectType;
  if (input.columns) {
    validateViewFields(objectType, input.columns);
  }
  if (input.filters) {
    validateViewFields(
      objectType,
      input.filters.map((filter) => filter.field)
    );
  }
  if (input.sort) {
    validateViewFields(
      objectType,
      input.sort.map((entry) => entry.field)
    );
  }

  return {
    ...input,
    objectType
  };
}

function validateViewFields(objectType: ViewObjectType, fields: string[]) {
  const invalid = fields.filter((field) => !isAllowedViewField(objectType, field));
  if (invalid.length > 0) {
    throw new Error(`invalid_view_fields:${invalid.join(",")}`);
  }
}

function defaultViewColumns(objectType: ViewObjectType) {
  return isLegacyViewObjectType(objectType) ? legacyDefaultViewColumns[objectType] : xrmDefaultViewColumns;
}

function isLegacyViewObjectType(objectType: string): objectType is LegacyViewObjectType {
  return legacyViewObjectTypes.includes(objectType as LegacyViewObjectType);
}

function isAllowedViewField(objectType: ViewObjectType, field: string) {
  if (field.startsWith("fields.") || field.startsWith("relationships.")) {
    return true;
  }
  if (xrmCoreViewFields.has(field)) {
    return true;
  }
  if (isLegacyViewObjectType(objectType) && legacyViewFields[objectType].includes(field)) {
    return true;
  }
  return /^[a-zA-Z][a-zA-Z0-9_-]*$/.test(field);
}

function parseViewFilters(value: unknown, objectType: ViewObjectType) {
  const filters = z.array(viewFilterSchema).parse(value ?? []);
  validateViewFields(
    objectType,
    filters.map((filter) => filter.field)
  );
  return filters;
}

function parseViewSort(value: unknown, objectType: ViewObjectType) {
  const sort = z.array(viewSortSchema).parse(value ?? []);
  validateViewFields(
    objectType,
    sort.map((entry) => entry.field)
  );
  return sort;
}

function parseViewColumns(value: unknown, objectType: ViewObjectType) {
  const columns = z.array(z.string().min(1)).parse(value ?? []);
  const resolved = columns.length > 0 ? columns : defaultViewColumns(objectType);
  validateViewFields(objectType, resolved);
  return resolved;
}

function getRecordValue(record: unknown, path: string): unknown {
  return path.split(".").reduce<unknown>((current, segment) => {
    if (!current || typeof current !== "object") {
      return undefined;
    }
    return (current as Record<string, unknown>)[segment];
  }, record);
}

function compareValues(left: unknown, right: unknown) {
  const leftValue = left instanceof Date ? left.getTime() : left;
  const rightValue = right instanceof Date ? right.getTime() : right;
  if (leftValue === rightValue) {
    return 0;
  }
  if (leftValue === undefined || leftValue === null) {
    return -1;
  }
  if (rightValue === undefined || rightValue === null) {
    return 1;
  }
  return String(leftValue).localeCompare(String(rightValue), undefined, { numeric: true, sensitivity: "base" });
}

function matchesViewFilter(record: unknown, filter: ViewFilter) {
  const value = getRecordValue(record, filter.field);
  const text = value === undefined || value === null ? "" : String(value).toLowerCase();
  const expected = filter.value === undefined || filter.value === null ? "" : String(filter.value).toLowerCase();

  switch (filter.operator) {
    case "equals":
      return text === expected;
    case "contains":
      return text.includes(expected);
    case "starts_with":
      return text.startsWith(expected);
    case "is_empty":
      return text.length === 0;
    case "is_not_empty":
      return text.length > 0;
    case "before":
      return dateValue(value) < dateValue(filter.value);
    case "after":
      return dateValue(value) > dateValue(filter.value);
  }
}

function dateValue(value: unknown) {
  if (value instanceof Date) {
    return value.getTime();
  }
  if (typeof value === "string" || typeof value === "number") {
    return new Date(value).getTime();
  }
  return Number.NaN;
}

function searchableRowText(record: unknown) {
  if (!record || typeof record !== "object") {
    return String(record ?? "").toLowerCase();
  }
  return JSON.stringify(record).toLowerCase();
}

function runViewPipeline<T>(rows: T[], filters: ViewFilter[], sort: ViewSort[], limit: number, query?: string | undefined) {
  const normalizedQuery = compactText(query)?.toLowerCase();
  const filtered = rows.filter((row) => {
    if (normalizedQuery && !searchableRowText(row).includes(normalizedQuery)) {
      return false;
    }
    return filters.every((filter) => matchesViewFilter(row, filter));
  });
  const sorted = [...filtered].sort((left, right) => {
    for (const entry of sort) {
      const comparison = compareValues(getRecordValue(left, entry.field), getRecordValue(right, entry.field));
      if (comparison !== 0) {
        return entry.direction === "desc" ? -comparison : comparison;
      }
    }
    return 0;
  });

  return {
    total: filtered.length,
    rows: sorted.slice(0, limit)
  };
}

function jsonObject(value: unknown): Record<string, unknown> {
  return value && typeof value === "object" && !Array.isArray(value) ? (value as Record<string, unknown>) : {};
}

function serviceError(message: string, statusCode: number, code = message) {
  const error = new Error(message) as Error & { statusCode: number; code: string };
  error.statusCode = statusCode;
  error.code = code;
  return error;
}

function parseOptionalDate(value: string | undefined, field: string) {
  if (!value) {
    return undefined;
  }
  const parsed = new Date(value);
  if (Number.isNaN(parsed.getTime())) {
    throw serviceError(`invalid_${field}`, 400, `invalid_${field}`);
  }
  return parsed;
}

const messageActivityTypes: ActivityType[] = ["message_sent", "message_received", "inmail_sent", "email_sent", "email_received"];

function xrmFields(record: { fields?: unknown } | null | undefined): Record<string, unknown> {
  return jsonObject(record?.fields);
}

function xrmField(record: { fields?: unknown; [key: string]: unknown } | null | undefined, key: string, fallback = "") {
  const fields = xrmFields(record);
  const value = fields[key] ?? record?.[key];
  return value === undefined || value === null || value === "" ? fallback : String(value);
}

function slugPart(value: string) {
  return (
    compactText(value)
      ?.toLowerCase()
      .replace(/[^a-z0-9]+/g, "-")
      .replace(/^-+|-+$/g, "")
      .slice(0, 64) || "source"
  );
}

function linesList(values: string[]) {
  return values.filter(Boolean).length > 0 ? values.filter(Boolean).map((value) => `- ${value}`).join("\n") : "- Not specified yet";
}

function multiLine(values: string[]) {
  return values.map((value) => compactText(value)).filter((value): value is string => Boolean(value)).join("\n");
}

function firstNonEmpty(...values: Array<unknown>) {
  for (const value of values) {
    if (typeof value === "string" && value.trim()) {
      return value.trim();
    }
    if (typeof value === "number" || typeof value === "boolean") {
      return String(value);
    }
  }
  return undefined;
}

function stringList(value: unknown): string[] {
  if (Array.isArray(value)) {
    return value.map((item) => String(item).trim()).filter(Boolean);
  }
  if (typeof value === "string") {
    return value
      .split(/\n|,/)
      .map((item) => item.trim())
      .filter(Boolean);
  }
  return [];
}

function sameStringList(left: unknown, right: unknown) {
  return JSON.stringify(stringList(left)) === JSON.stringify(stringList(right));
}

function actionKeyAliases(actionKey: string) {
  const normalized = slugPart(actionKey).replace(/-/g, "_");
  switch (normalized) {
    case "import_jobs":
    case "import_job":
    case "import_job_alert":
    case "import_job_alerts":
      return ["import_jobs", "import-jobs", "import-postings", "import job postings", "import job alerts"];
    case "rate_fit":
    case "fit_rubric":
    case "score_fit":
      return ["rate_fit", "fit-rubric", "rate-fit", "rate job fit", "calculate job fit", "score_fit"];
    case "prepare_application_packet":
    case "create_application_packet":
    case "application_packet":
      return ["prepare_application_packet", "create-application-packet", "application packet"];
    case "prepare_cv":
    case "cv_editor":
    case "cv":
      return ["prepare_cv", "cv-editor", "cv version", "cv_variant", "cv variant"];
    case "draft_cover_letter":
    case "cover_letter":
      return ["draft_cover_letter", "cover-letter", "cover letter"];
    case "prepare_follow_up":
    case "follow_up":
      return ["prepare_follow_up", "follow-up", "follow up"];
    case "summarize_ledger":
    case "summarize_context":
      return ["summarize_ledger", "summarize-ledger", "summarize relationship", "communication ledger"];
    default:
      return [normalized, slugPart(actionKey), actionKey];
  }
}

function matchesActionKey(record: { externalKey?: string | null; displayName?: string; fields?: unknown; [key: string]: unknown } | null | undefined, actionKey: string) {
  const aliases = actionKeyAliases(actionKey).map((alias) => alias.toLowerCase());
  const fields = xrmFields(record);
  const haystack = [
    fields["actionKey"],
    fields["key"],
    fields["blueprintKind"],
    fields["title"],
    record?.externalKey,
    record?.displayName
  ]
    .map((value) => String(value ?? "").toLowerCase())
    .join(" ");
  return aliases.some((alias) => haystack.includes(alias));
}

function jobSearchActionIdentity(record: { externalKey?: string | null; displayName?: string; fields?: unknown; [key: string]: unknown }) {
  const configuredKey = xrmField(record, "actionKey");
  if (configuredKey) {
    return actionKeyAliases(configuredKey)[0] ?? slugPart(configuredKey);
  }
  const knownKeys = ["import_jobs", "rate_fit", "prepare_cv", "draft_cover_letter", "prepare_follow_up", "summarize_ledger", "prepare_application_packet", "inspect_view"];
  const matchedKey = knownKeys.find((key) => matchesActionKey(record, key));
  return matchedKey ? (actionKeyAliases(matchedKey)[0] ?? slugPart(matchedKey)) : slugPart(record.externalKey ?? record.displayName ?? "");
}

function actionBlueprintCustomized(defaultFields: Record<string, unknown>, fields: Record<string, unknown>) {
  return (
    String(fields["instructions"] ?? "") !== String(defaultFields["instructions"] ?? "") ||
    !sameStringList(fields["requiredContext"], defaultFields["requiredContext"]) ||
    !sameStringList(fields["outputContract"], defaultFields["outputContract"]) ||
    !sameStringList(fields["writesTo"], defaultFields["writesTo"]) ||
    String(fields["approvalPolicy"] ?? "") !== String(defaultFields["approvalPolicy"] ?? "")
  );
}

function mergeActionBlueprintFields(
  baseFields: Record<string, unknown>,
  existingRecord: { fields?: unknown } | null | undefined,
  override: z.infer<typeof jobSearchSetupActionSchema> | undefined
) {
  const existingFields = xrmFields(existingRecord);
  const existingCustomizedValue = existingFields["customized"];
  const explicitCustomized = existingCustomizedValue === true || String(existingCustomizedValue ?? "").toLowerCase() === "true";
  const explicitUncustomized = existingCustomizedValue === false || String(existingCustomizedValue ?? "").toLowerCase() === "false";
  const existingCustomized = explicitCustomized || (!explicitUncustomized && actionBlueprintCustomized(baseFields, existingFields));
  const editableKeys = ["instructions", "requiredContext", "outputContract", "writesTo", "approvalPolicy"] as const;
  const preserved = existingCustomized
    ? Object.fromEntries(editableKeys.filter((key) => existingFields[key] !== undefined).map((key) => [key, existingFields[key]]))
    : {};
  const overrideFields = override
    ? {
        ...(override.instructions !== undefined ? { instructions: override.instructions } : {}),
        ...(override.requiredContext !== undefined ? { requiredContext: override.requiredContext } : {}),
        ...(override.outputContract !== undefined ? { outputContract: override.outputContract } : {}),
        ...(override.writesTo !== undefined ? { writesTo: override.writesTo } : {}),
        ...(override.approvalPolicy !== undefined ? { approvalPolicy: override.approvalPolicy } : {}),
        ...(override.status !== undefined ? { status: override.status } : {})
      }
    : {};
  const fields = {
    ...baseFields,
    ...preserved,
    ...overrideFields
  };
  return {
    ...fields,
    customized: override?.customized ?? actionBlueprintCustomized(baseFields, fields)
  };
}

function actionApprovalRequired(record: { fields?: unknown } | null | undefined) {
  const fields = xrmFields(record);
  const value = fields["approvalRequired"];
  if (typeof value === "boolean") {
    return value;
  }
  const text = String(value ?? "").toLowerCase();
  if (!text.trim()) {
    return false;
  }
  if (["false", "no", "none", "not_required", "not required"].some((entry) => text.includes(entry))) {
    return false;
  }
  return ["true", "yes", "required", "human", "approval", "always"].some((entry) => text.includes(entry));
}

function actionApprovalDecision(record: { fields?: unknown } | null | undefined) {
  return xrmField(record, "approvalDecision", xrmField(record, "status")).toLowerCase();
}

function actionIsApproved(record: { fields?: unknown } | null | undefined) {
  return ["approved", "not_required"].includes(actionApprovalDecision(record));
}

function actionIsRejected(record: { fields?: unknown } | null | undefined) {
  return actionApprovalDecision(record) === "rejected" || xrmField(record, "status").toLowerCase() === "rejected";
}

function actionKindDeclaresExternalEffect(value: string) {
  return /^(send|upload|apply|submit|message|email|inmail|connect|post)_/.test(value.toLowerCase());
}

function actionSafetyDeclaresExternalEffect(value: string) {
  const safetyClass = value.toLowerCase();
  return (
    safetyClass.includes("external_send") ||
    safetyClass.includes("external_upload") ||
    safetyClass.includes("external_apply") ||
    safetyClass.includes("external_message") ||
    safetyClass.includes("external_effect")
  );
}

function actionResultDeclaresExternalEffect(input: { resultType?: string; externalEffectDeclared?: boolean }) {
  return Boolean(input.externalEffectDeclared) || String(input.resultType ?? "").startsWith("external_");
}

function actionResultHasProof(input: { proof?: string | undefined; externalReference?: string | undefined; externalUrl?: string | undefined }) {
  return Boolean(compactText(input.proof) || compactText(input.externalReference) || compactText(input.externalUrl));
}

function actionReceiptFields(fields: Record<string, unknown>) {
  return {
    targetRecordId: fields["targetRecordId"] ?? "",
    evidence: fields["evidence"] ?? "",
    safetyClass: fields["safetyClass"] ?? "",
    approvalDecision: fields["approvalDecision"] ?? "",
    runId: fields["runId"] ?? "",
    externalEffectDeclared: fields["externalEffectDeclared"] ?? false
  };
}

async function findXrmRecordByReference(db: Database, objectTypeSlug: string | undefined, recordRef: string | undefined) {
  const ref = compactText(recordRef);
  if (!ref) {
    return undefined;
  }

  const uuidResult = z.string().uuid().safeParse(ref);
  if (uuidResult.success) {
    return db.query.xrmRecords.findFirst({
      where: and(eq(xrmRecords.id, ref), isNull(xrmRecords.deletedAt)),
      with: { objectType: true }
    });
  }

  if (!objectTypeSlug) {
    return undefined;
  }

  const objectType = await db.query.xrmObjectTypes.findFirst({ where: eq(xrmObjectTypes.slug, objectTypeSlug) });
  if (!objectType) {
    return undefined;
  }

  return db.query.xrmRecords.findFirst({
    where: and(
      eq(xrmRecords.objectTypeId, objectType.id),
      isNull(xrmRecords.deletedAt),
      or(eq(xrmRecords.externalKey, ref), eq(xrmRecords.displayName, ref))
    ),
    with: { objectType: true }
  });
}

function jobDedupeKey(input: { company?: string | undefined; title?: string | undefined; role?: string | undefined; location?: string | undefined; url?: string | undefined }) {
  const normalizedUrl = normalizeUrl(input.url);
  if (normalizedUrl) {
    return normalizedUrl;
  }
  return [input.company, input.title ?? input.role, input.location]
    .map((value) => slugPart(String(value ?? "")))
    .filter(Boolean)
    .join("|");
}

function defaultJobSearchSetup(): JobSearchSetup {
  return jobSearchSetupSchema.parse({});
}

function buildJobSearchProfileFields(input: JobSearchSetup) {
  const profile = input.profile;
  const mustHave = profile.mustHave.length > 0 ? profile.mustHave : input.fitRubric.mustHave;
  const niceToHave = profile.niceToHave.length > 0 ? profile.niceToHave : input.fitRubric.niceToHave;
  const exclusions = profile.exclusions.length > 0 ? profile.exclusions : input.fitRubric.exclusions;
  const missingWarnings = [
    input.sources.length === 0 ? "No sources configured." : "",
    input.cvStrategy.baseCvPath ? "" : "Base CV path is missing.",
    input.coverLetterStrategy.mode !== "never" && !input.coverLetterStrategy.templatePath ? "Cover-letter template path is missing." : "",
    mustHave.length === 0 ? "Must-have criteria are missing." : "",
    input.automationPolicy.approvalRequired ? "" : "External-action approval is not required by policy."
  ].filter(Boolean);

  return {
    title: profile.title,
    status: "active",
    targetRoles: multiLine(profile.targetRoles),
    targetLocations: multiLine(profile.targetLocations),
    workMode: profile.workMode,
    seniority: profile.seniority,
    mustHave: multiLine(mustHave),
    niceToHave: multiLine(niceToHave),
    exclusions: multiLine(exclusions),
    baseCvPath: input.cvStrategy.baseCvPath,
    coverLetterTemplatePath: input.coverLetterStrategy.templatePath,
    fitThreshold: profile.fitThreshold || input.fitRubric.threshold,
    pushableThreshold: profile.pushableThreshold,
    preferredApplicationChannels: multiLine(profile.preferredApplicationChannels),
    dailyLoop: [
      "Read Source Inbox.",
      "Dedupe or promote raw signals.",
      "Score canonical jobs with evidence.",
      "Prepare draft-only packets for high-fit roles.",
      "Ask the human before any external submission.",
      "Record every external action in the communication ledger."
    ].join("\n"),
    agentInstructions:
      profile.agentInstructions ||
      "Use this profile before scoring or drafting. Create raw_job_signal records first, promote canonical jobs only after dedupe, create job_fit records with current and pushable scores, and create application_packet records as drafts. Never send, upload, or apply externally.",
    humanInstructions:
      profile.humanInstructions ||
      "Confirm sources, CV claims, cover letter text, fit threshold overrides, final application channel, and any external submission.",
    missingWarnings: missingWarnings.join("\n")
  };
}

function buildJobSearchSetupPlaybook(input: JobSearchSetup) {
  const sourceLines = input.sources.map((source) => {
    const url = source.sourceUrl ? ` (${source.sourceUrl})` : "";
    return `- ${source.title}: ${source.channel}, ${source.cadence}${url}`;
  });

  return [
    "# Job search operating playbook",
    "",
    "## Goal",
    "Run a local job application system in oXRM. Sources create job postings and alerts, fit scoring creates suggestions, humans approve applications and external messages, and all communication is recorded back to the job application ledger.",
    "",
    "## Sources",
    sourceLines.length > 0 ? sourceLines.join("\n") : "- Add at least one job board, career page, recruiter inbox, referral queue, CSV, or manual source.",
    "",
    "## CV workflow",
    `Mode: ${input.cvStrategy.mode}`,
    `Base CV path: ${input.cvStrategy.baseCvPath || "Not set"}`,
    input.cvStrategy.variantPolicy || "Improve the canonical/base CV for fit. Do not create additional CV versions unless explicitly approved for a specific role.",
    input.cvStrategy.editorInstructions || "Draft concise CV edit suggestions against the canonical CV. Keep every claim factual and grounded in the base CV.",
    "",
    "## Cover letter workflow",
    `Mode: ${input.coverLetterStrategy.mode}`,
    `Threshold: ${input.coverLetterStrategy.threshold}`,
    `Template path: ${input.coverLetterStrategy.templatePath || "Not set"}`,
    input.coverLetterStrategy.editorInstructions || "Generate cover letters as drafts only. Human approval is required before external use.",
    "",
    "## Fit rubric",
    `Mode: ${input.fitRubric.mode}`,
    `High-fit threshold: ${input.fitRubric.threshold}`,
    "Must have:",
    linesList(input.fitRubric.mustHave),
    "Nice to have:",
    linesList(input.fitRubric.niceToHave),
    "Exclusions:",
    linesList(input.fitRubric.exclusions),
    input.fitRubric.instructions || "Score fit from the job description, CV context, seniority, location, constraints, and evidence. Explain uncertainty.",
    "",
    "## Automation policy",
    `Level: ${input.automationPolicy.level}`,
    `Approval required: ${input.automationPolicy.approvalRequired ? "yes" : "no"}`,
    `Allowed actions: ${input.automationPolicy.allowedActions.join(", ") || "none"}`,
    "",
    "## Daily timers",
    `Import and scoring: ${input.schedule.importCadence} (${input.schedule.timezone})`,
    `Review and drafts: ${input.schedule.reviewCadence} (${input.schedule.timezone})`,
    "",
    "## Human control",
    "Humans control final CV edits, final cover letters, applications, sends, uploads, replies, approvals, and rejection decisions.",
    "",
    "## Agent loop",
    "Read sources -> create or update job postings -> calculate fit -> suggest next actions -> draft CV/cover/follow-up artifacts -> wait for human approval -> record the external action and next follow-up."
  ].join("\n");
}

function buildJobSearchAgentPrompt(input: JobSearchSetup) {
  return [
    "Use oXRM as the local source of truth for this job search.",
    "Read oxrm://setup/job-search and oxrm://playbook/job-search before changing records.",
    "Import or paste job postings into XRM records with source URLs and raw job descriptions.",
    "Create job_fit records using the configured rubric. Treat scores as suggestions.",
    "Create application records only for jobs that pass the configured threshold or are explicitly requested by the human.",
    "Draft CV edit suggestions against the canonical CV, cover letters, recruiter follow-ups, and application tasks only. Do not create extra CV files unless explicitly approved. Do not send or upload externally.",
    `Human approval required: ${input.automationPolicy.approvalRequired ? "yes" : "no"}.`,
    `Daily review cadence: ${input.schedule.reviewCadence}.`
  ].join("\n");
}

function jobSearchActionInput(input: JobSearchSetup, actionKey: string) {
  return input.actions.find((action) => actionKeyAliases(actionKey).some((alias) => matchesActionKey({ fields: action }, alias)));
}

function buildJobSearchActionBlueprints(
  input: JobSearchSetup,
  existingBlueprints: Array<{ fields?: unknown; externalKey?: string | null; displayName?: string; [key: string]: unknown }> = []
) {
  const baseBlueprints = [
    {
      key: "import-jobs",
      actionKey: "import_jobs",
      title: "Import job alerts and postings",
      appliesToViewKey: "job_search.source_inbox",
      appliesToObjectType: "source_config",
      trigger: input.schedule.importCadence,
      automationLevel: input.automationPolicy.level,
      approvalRequired: "No approval for local import; approval required before external action.",
      inputs: "Source URL, alert email/thread, raw description, recruiter email, company, role, location, platform, received date.",
      outputs: "Raw Job Signal and canonical Job Posting records with source URL, raw description, extraction notes, and dedupe status.",
      instructions:
        "Import only from configured sources. Preserve the original alert, URL, and raw job description. Create a raw_job_signal first, run dedupe, and promote only clear canonical jobs. Do not apply, message, upload, or claim external action.",
      requiredContext: ["oxrm://setup/job-search", "job_search.sources", "source_config.importInstructions", "source URL or Gmail/thread context"],
      outputContract: ["raw_job_signal.title", "raw_job_signal.rawText", "raw_job_signal.postingUrl", "raw_job_signal.dedupeStatus", "job.title", "job.company", "job.fullDescription"],
      writesTo: ["raw_job_signal", "job"],
      approvalPolicy: "No human approval is required for local import; approval is required before using real credentials or taking external action.",
      humanControl: "Humans decide which sources and credentials exist. Agents must not use hidden credentials.",
      riskLevel: "medium"
    },
    {
      key: "fit-rubric",
      actionKey: "rate_fit",
      title: "Rate JD/CV fit",
      appliesToViewKey: "job_search.jobs",
      appliesToObjectType: "job",
      trigger: "new_or_updated_job_posting",
      automationLevel: input.fitRubric.mode,
      approvalRequired: "No approval to score; human approval before applying.",
      inputs: [
        `Threshold: ${input.fitRubric.threshold}`,
        `Must have: ${input.fitRubric.mustHave.join(", ") || "not specified"}`,
        `Nice to have: ${input.fitRubric.niceToHave.join(", ") || "not specified"}`,
        `Exclusions: ${input.fitRubric.exclusions.join(", ") || "not specified"}`,
        input.fitRubric.instructions
      ]
        .filter(Boolean)
        .join("\n"),
      outputs: "Job Fit record with fitRate, currentFitRate, pushableFitRate, confidence, evidence, gaps, risks, reasonNotHigher, and recommendedAction.",
      instructions:
        input.fitRubric.instructions ||
        "Score only from evidence in the job description, configured profile, and CV context. Include current fit, pushable fit after honest document positioning, confidence, strengths, gaps, risks, reason not higher, and the next local action.",
      requiredContext: ["oxrm://profile/job-search", "job.fullDescription", "job.requirements", "job.responsibilities", "base CV path or CV text", "existing job_fit history"],
      outputContract: [
        "fitRate",
        "currentFitRate",
        "pushableFitRate",
        "confidence",
        "fitSummary",
        "evidence",
        "mustHaveMatches",
        "mustHaveGaps",
        "niceToHaveMatches",
        "exclusionRisks",
        "reasonNotHigher",
        "suggestedCvChanges",
        "recommendedAction"
      ],
      writesTo: ["job_fit", "job"],
      approvalPolicy: "No approval is required to create a local fit score. Human approval is required before applying or sending documents.",
      humanControl: "Humans can override fit scores and archive jobs.",
      riskLevel: "low"
    },
    {
      key: "cv-editor",
      actionKey: "prepare_cv",
      title: "Prepare CV for an application packet",
      appliesToViewKey: "job_search.applications",
      appliesToObjectType: "application",
      trigger: "high_fit_application_candidate",
      automationLevel: input.automationPolicy.level,
      approvalRequired: "Always required before upload or send.",
      inputs: [
        `Mode: ${input.cvStrategy.mode}`,
        `Base CV path: ${input.cvStrategy.baseCvPath || "not set"}`,
        input.cvStrategy.variantPolicy,
        input.cvStrategy.editorInstructions
      ]
        .filter(Boolean)
        .join("\n"),
      outputs: "CV version or draft body with factual change summary, validation notes, and application packet links.",
      instructions:
        input.cvStrategy.editorInstructions ||
        "Prepare local CV wording for the selected job using only factual claims present in the base CV or verified profile. Keep edits draft-only and record what changed.",
      requiredContext: ["baseCvPath", "job.fullDescription", "job_fit.evidence", "job_fit.gaps", "application_packet"],
      outputContract: ["cv_version.title", "cv_version.changeSummary", "cv_version.validationNotes", "cv_version.body or sourcePath", "application_packet.cvVersionId"],
      writesTo: ["cv_version", "application_packet"],
      approvalPolicy: "Human approval is always required before using, uploading, or sending a CV externally.",
      humanControl: "Humans approve factual claims, final wording, and external upload.",
      riskLevel: "high"
    },
    {
      key: "cover-letter",
      actionKey: "draft_cover_letter",
      title: "Draft cover letter for an application packet",
      appliesToViewKey: "job_search.applications",
      appliesToObjectType: "application",
      trigger: `fit_rate_above_${input.coverLetterStrategy.threshold}`,
      automationLevel: input.coverLetterStrategy.mode,
      approvalRequired: "Always required before send or upload.",
      inputs: [
        `Mode: ${input.coverLetterStrategy.mode}`,
        `Template path: ${input.coverLetterStrategy.templatePath || "not set"}`,
        parsedCoverLetterThreshold(input),
        input.coverLetterStrategy.editorInstructions
      ]
        .filter(Boolean)
        .join("\n"),
      outputs: "Cover Letter record with draft body, summary, and application packet link.",
      instructions:
        input.coverLetterStrategy.editorInstructions ||
        "Draft concise cover-letter text only when the configured policy allows it. Use evidence from the CV, fit record, and job description. Never invent experience.",
      requiredContext: ["coverLetterTemplatePath", "job.fullDescription", "job_fit.fitSummary", "job_fit.suggestedCoverLetterAngle", "selected CV"],
      outputContract: ["cover_letter.title", "cover_letter.body", "cover_letter.summary", "cover_letter.validationNotes", "application_packet.coverLetterId"],
      writesTo: ["cover_letter", "application_packet"],
      approvalPolicy: "Human approval is always required before sending or uploading a cover letter.",
      humanControl: "Humans approve final cover letters and decide whether to use one.",
      riskLevel: "high"
    },
    {
      key: "follow-up",
      actionKey: "prepare_follow_up",
      title: "Prepare follow-up from application history",
      appliesToViewKey: "job_search.applications",
      appliesToObjectType: "application",
      trigger: input.schedule.reviewCadence,
      automationLevel: input.automationPolicy.level,
      approvalRequired: "Always required before sending.",
      inputs: "Application stage, communication ledger, responsible person, last touch, due date, and previous drafts.",
      outputs: "Action Suggestion with recommended action, reason, evidence, draft output, approval state, and due date.",
      instructions:
        "Read the application, communication ledger, responsible contact, last touch, and next action date. Draft one short follow-up or next-step recommendation. Do not send anything; create a local suggestion or draft only.",
      requiredContext: ["application", "communication ledger", "responsible contact", "last inbound/outbound", "nextActionAt", "existing drafts"],
      outputContract: ["action_suggestion.title", "action_suggestion.recommendedAction", "action_suggestion.reason", "action_suggestion.evidence", "action_suggestion.draftOutput", "action_suggestion.approvalRequired"],
      writesTo: ["action_suggestion", "approval_request"],
      approvalPolicy: "Human approval is required before any message is sent or external outcome is recorded.",
      humanControl: "Humans send externally and then record what happened.",
      riskLevel: "medium"
    },
    {
      key: "summarize-ledger",
      actionKey: "summarize_ledger",
      title: "Summarize application thread and ledger",
      appliesToViewKey: "job_search.applications",
      appliesToObjectType: "application",
      trigger: "before_review_or_follow_up",
      automationLevel: "manual",
      approvalRequired: "Not required; read-only summary.",
      inputs: "Application, linked job, fit record, communication ledger, tasks, contacts, documents, and approval history.",
      outputs: "Short status summary, open questions, missing data, commitments, and suggested next local action.",
      instructions:
        "Summarize the current application state from local records and confirmed external events. Separate facts from assumptions, list open commitments, and recommend the next local action.",
      requiredContext: ["application", "job", "job_fit", "application_packet", "communication ledger", "tasks", "action_suggestions"],
      outputContract: ["latestStatus", "confirmedFacts", "openQuestions", "commitments", "missingData", "recommendedAction"],
      writesTo: ["none"],
      approvalPolicy: "No approval is required for read-only summaries. Approval is required before creating or executing follow-up actions.",
      humanControl: "Humans decide whether the summary should become a task, note, or follow-up suggestion.",
      riskLevel: "low"
    }
  ];

  return baseBlueprints.map((blueprint) => {
    const existing = existingBlueprints.find((record) => matchesActionKey(record, blueprint.actionKey) || matchesJobSearchBlueprint(record, [blueprint.key]));
    const override = jobSearchActionInput(input, blueprint.actionKey);
    const baseFields = {
      ...blueprint,
      blueprintKind: blueprint.key,
      templateKey: "job_search",
      status: "active",
      defaultVersion: "2026-07"
    };
    return {
      ...blueprint,
      fields: mergeActionBlueprintFields(baseFields, existing, override)
    };
  });
}

function parsedCoverLetterThreshold(input: JobSearchSetup) {
  return `Threshold: ${input.coverLetterStrategy.threshold}`;
}

function jobSearchSetupGaps(input: {
  sources: unknown[];
  timers: unknown[];
  blueprints: unknown[];
  playbook?: unknown;
  profile?: unknown;
}) {
  const gaps: string[] = [];
  if (!input.profile) gaps.push("Create the active job-search profile.");
  if (input.sources.length === 0) gaps.push("Add at least one job source.");
  if (input.timers.length === 0) gaps.push("Add daily import/review timers.");
  if (input.blueprints.length === 0) gaps.push("Add action blueprints for fit scoring, CV editing, cover letters, and follow-ups.");
  if (!input.playbook) gaps.push("Generate the job search playbook.");
  return gaps;
}

function hasFieldText(record: { fields?: unknown; [key: string]: unknown } | null | undefined, key: string) {
  return xrmField(record, key).trim().length > 0;
}

function matchesJobSearchBlueprint(
  record: { fields?: unknown; externalKey?: string | null; displayName?: string; [key: string]: unknown } | null | undefined,
  aliases: string[]
) {
  if (aliases.some((alias) => matchesActionKey(record, alias))) {
    return true;
  }
  const haystack = [
    xrmField(record, "actionKey"),
    xrmField(record, "blueprintKind"),
    xrmField(record, "title"),
    xrmField(record, "appliesToObjectType"),
    xrmField(record, "appliesToViewKey"),
    xrmField(record, "inputs"),
    xrmField(record, "outputs"),
    record?.externalKey ?? "",
    record?.displayName ?? ""
  ]
    .join(" ")
    .toLowerCase();
  return aliases.some((alias) => haystack.includes(alias.toLowerCase()));
}

function buildJobSearchSetupReadiness(input: {
  sources: Array<{ fields?: unknown; externalKey?: string | null; displayName?: string; [key: string]: unknown }>;
  timers: Array<{ fields?: unknown; externalKey?: string | null; displayName?: string; [key: string]: unknown }>;
  blueprints: Array<{ fields?: unknown; externalKey?: string | null; displayName?: string; [key: string]: unknown }>;
  views: Array<{ key: string }>;
  playbook?: { fields?: unknown; externalKey?: string | null; displayName?: string; [key: string]: unknown } | undefined;
  profile?: { fields?: unknown; externalKey?: string | null; displayName?: string; [key: string]: unknown } | undefined;
}) {
  const todos: JobSearchSetupTodo[] = [];
  const warnings: JobSearchSetupWarning[] = [];
  const viewKeys = new Set(input.views.map((view) => view.key));
  const findBlueprint = (...aliases: string[]) => input.blueprints.find((record) => matchesJobSearchBlueprint(record, aliases));
  const hasBlueprint = (...aliases: string[]) => Boolean(findBlueprint(...aliases));
  const hasTimer = (key: string) =>
    input.timers.some((record) =>
      [record.externalKey ?? "", record.displayName ?? "", xrmField(record, "title"), xrmField(record, "task"), xrmField(record, "blueprint")]
        .join(" ")
        .toLowerCase()
        .includes(key)
    );

  const todo = (item: Omit<JobSearchSetupTodo, "status">) => todos.push({ ...item, status: "open" });
  const warning = (item: Omit<JobSearchSetupWarning, "severity">) => warnings.push({ ...item, severity: "warning" });

  if (!input.playbook) {
    todo({
      key: "playbook.missing",
      category: "playbook",
      severity: "blocking",
      owner: "system",
      title: "Generate the job-search playbook",
      why: "Agents need a single operating contract before they import, score, draft, or update job-search records.",
      suggestedAction: "Run ./oxrm cli setup:job-search to generate the playbook and setup records.",
      agentInstruction: "Do not operate the job-search workflow until the playbook exists."
    });
  }

  if (!input.profile) {
    todo({
      key: "profile.missing",
      category: "profile",
      severity: "blocking",
      owner: "human",
      title: "Create the active job-search profile",
      why: "Agents need target roles, constraints, CV source, fit threshold, and channel policy before they can score or draft consistently.",
      suggestedAction: "Run job-search setup and fill the profile section, especially target roles, exclusions, base CV path, and fit threshold.",
      agentInstruction: "Ask the human for the missing profile before importing, scoring, drafting, or creating packets."
    });
  } else {
    const title = xrmField(input.profile, "title", input.profile.displayName ?? "Job-search profile");
    if (!hasFieldText(input.profile, "targetRoles")) {
      warning({
        key: "profile.target_roles_missing",
        category: "profile",
        message: `${title} has no target roles.`,
        suggestedAction: "Add target roles so fit scoring can reject irrelevant jobs instead of ranking everything."
      });
    }
    if (!hasFieldText(input.profile, "baseCvPath")) {
      warning({
        key: "profile.base_cv_missing",
        category: "profile",
        message: `${title} has no base CV path.`,
        suggestedAction: "Link the canonical CV source file before asking an agent to draft CV changes."
      });
    }
    if (!hasFieldText(input.profile, "exclusions")) {
      warning({
        key: "profile.exclusions_missing",
        category: "profile",
        message: `${title} has no exclusions.`,
        suggestedAction: "Add explicit no-go constraints such as location, role type, seniority, or unsupported technologies."
      });
    }
  }

  if (input.sources.length === 0) {
    todo({
      key: "sources.missing",
      category: "sources",
      severity: "blocking",
      owner: "human",
      title: "Add at least one job source",
      why: "The agent cannot import job postings or alerts without a configured source.",
      suggestedAction: "Add a job board, company career page, recruiter inbox, CSV import, API, referral list, or manual URL source.",
      agentInstruction: "Ask the human for sources before creating job postings."
    });
  }

  for (const source of input.sources) {
    const title = xrmField(source, "title", source.displayName ?? "Source");
    const keySuffix = slugPart(title);
    if (!hasFieldText(source, "importInstructions")) {
      warning({
        key: `sources.${keySuffix}.missing_import_instructions`,
        category: "sources",
        message: `${title} has no import instructions.`,
        suggestedAction: "Describe what fields the agent should capture, how to dedupe, and which credentials or privacy limits apply."
      });
    }
    const channel = xrmField(source, "channel", "manual");
    if (channel !== "manual" && !hasFieldText(source, "sourceUrl")) {
      warning({
        key: `sources.${keySuffix}.missing_url`,
        category: "sources",
        message: `${title} has no URL or mailbox reference.`,
        suggestedAction: "Add a source URL, mailbox reference, file path, or API endpoint so the agent knows where to look."
      });
    }
  }

  if (!hasBlueprint("fit-rubric", "rate-fit", "rate job fit", "calculate job fit")) {
    todo({
      key: "fit_rubric.missing",
      category: "fit",
      severity: "blocking",
      owner: "human",
      title: "Define the fit calculation blueprint",
      why: "The agent needs a rubric and threshold before it can rank job postings.",
      suggestedAction: "Configure must-have criteria, exclusions, threshold, and evidence discipline.",
      agentInstruction: "Do not score jobs until the rubric exists."
    });
  } else {
    const rubric = findBlueprint("fit-rubric", "rate-fit", "rate job fit", "calculate job fit");
    const inputs = xrmField(rubric, "inputs");
    if (inputs.includes("not specified")) {
      warning({
        key: "fit_rubric.criteria_weak",
        category: "fit",
        message: "Fit rubric exists, but some must-have, nice-to-have, or exclusion criteria are not specified.",
        suggestedAction: "Add explicit criteria so LLM scoring is disciplined and explainable."
      });
    }
  }

  if (!hasBlueprint("cv-editor", "create-application-packet", "cv version", "cv_variant", "cv variant")) {
    todo({
      key: "cv.blueprint_missing",
      category: "documents",
      severity: "blocking",
      owner: "human",
      title: "Define the CV editing blueprint",
      why: "The agent needs document boundaries before it can safely draft CV edits.",
      suggestedAction: "Configure CV mode, base CV path, tailoring policy, and editing rules.",
      agentInstruction: "Do not draft CV edits until the CV blueprint exists."
    });
  } else {
    const cv = findBlueprint("cv-editor", "create-application-packet", "cv version", "cv_variant", "cv variant");
    if (xrmField(cv, "inputs").includes("not set")) {
      warning({
        key: "cv.base_missing",
        category: "documents",
        message: "No base CV path is linked in the CV blueprint.",
        suggestedAction: "Link the canonical/base CV file so the agent can propose fit-improving edits without inventing source material or creating extra CV copies."
      });
    }
  }

  if (!hasBlueprint("cover-letter", "cover letter", "create-application-packet")) {
    todo({
      key: "cover_letter.blueprint_missing",
      category: "documents",
      severity: "blocking",
      owner: "human",
      title: "Define the cover-letter blueprint",
      why: "The agent needs a policy for when cover letters are drafted and which template to use.",
      suggestedAction: "Configure cover-letter mode, threshold, template path, and drafting instructions.",
      agentInstruction: "Do not draft cover letters until the cover-letter policy exists."
    });
  } else {
    const cover = findBlueprint("cover-letter", "cover letter", "create-application-packet");
    if (!xrmField(cover, "automationLevel").includes("never") && xrmField(cover, "inputs").includes("not set")) {
      warning({
        key: "cover_letter.template_missing",
        category: "documents",
        message: "Cover-letter drafting is enabled but no template path is linked.",
        suggestedAction: "Add a cover-letter template path or switch the policy to manual/never."
      });
    }
  }

  if (!hasBlueprint("follow-up", "follow up")) {
    todo({
      key: "follow_up.blueprint_missing",
      category: "followups",
      severity: "blocking",
      owner: "human",
      title: "Define the follow-up blueprint",
      why: "Follow-up drafting needs a rule for last touch, due dates, responsible person, and approval.",
      suggestedAction: "Configure the follow-up action blueprint and keep external sends human-approved.",
      agentInstruction: "Do not draft recruiter follow-ups until the follow-up blueprint exists."
    });
  }

  if (!hasTimer("import") || !hasTimer("review")) {
    todo({
      key: "timers.missing",
      category: "automation",
      severity: "blocking",
      owner: "system",
      title: "Create daily import and review timers",
      why: "The daily agent loop needs explicit cadence records even before background scheduling is automated.",
      suggestedAction: "Run setup again or add import/review timer records.",
      agentInstruction: "Use timers as operating instructions; do not assume a background job already ran."
    });
  }

  const requiredViews = [
    ["job_search.source_inbox", "Source Inbox view"],
    ["job_search.jobs", "Job postings view"],
    ["job_search.job_fits", "Job fit view"],
    ["job_search.applications", "Applications view"],
    ["job_search.application_packets", "Application Packets view"]
  ] as const;
  for (const [key, label] of requiredViews) {
    if (!viewKeys.has(key)) {
      todo({
        key: `views.${key}.missing`,
        category: "views",
        severity: "blocking",
        owner: "system",
        title: `Add ${label}`,
        why: "Agents and humans need saved views to inspect the workflow consistently.",
        suggestedAction: `Create or restore the ${key} saved view.`,
        agentInstruction: `Do not rely only on ad hoc search when ${key} is missing.`
      });
    }
  }

  const recommendedViews = [
    ["job_search.profile", "job-search profile"],
    ["job_search.sources", "sources"],
    ["job_search.documents", "CV/document drafts"],
    ["job_search.cv_bank", "CV bank"],
    ["job_search.cover_letters", "cover letters"],
    ["job_search.communication_ledger", "communication ledger"],
    ["job_search.followups_due", "follow-ups due"],
    ["job_search.action_suggestions", "action suggestions"]
  ] as const;
  for (const [key, label] of recommendedViews) {
    if (!viewKeys.has(key)) {
      warning({
        key: `views.${key}.missing`,
        category: "views",
        message: `Recommended view is missing: ${label}.`,
        suggestedAction: `Create or restore ${key} so the setup is easier to operate.`
      });
    }
  }

  const hasApprovalLanguage = input.blueprints.some((record) => xrmField(record, "approvalRequired").toLowerCase().includes("required"));
  if (!hasApprovalLanguage) {
    warning({
      key: "approval.boundary_unclear",
      category: "approval",
      message: "No clear approval boundary was found in action blueprints.",
      suggestedAction: "Mark external sends, uploads, applications, and recruiter messages as human-approved only."
    });
  }

  const readinessScore = Math.max(
    0,
    Math.min(
      100,
      100 -
        todos.filter((item) => item.severity === "blocking").length * 14 -
        warnings.length * 6 -
        todos.filter((item) => item.severity === "suggestion").length * 3
    )
  );
  const blockingTodos = todos.filter((item) => item.severity === "blocking");
  const warningTodos: JobSearchSetupTodo[] = warnings.map((item) => ({
    key: item.key,
    category: item.category,
    severity: "warning",
    owner: "human",
    status: "open",
    title: item.message,
    why: item.message,
    suggestedAction: item.suggestedAction,
    agentInstruction: "Warn the human and adapt the related agent action until this setup item is resolved."
  }));
  const allTodos = [...todos, ...warningTodos];
  const agentDirections = [
    "Read oxrm://setup/job-search and oxrm://playbook/job-search before writing job-search records.",
    blockingTodos.length > 0
      ? "Resolve blocking setup todos before importing, scoring, drafting, or creating application records."
      : "Setup has no blocking gaps; run the daily loop: read sources, inspect postings, score fit, propose actions, and draft only.",
    warnings.some((item) => item.key.startsWith("cv."))
      ? "If the base CV is missing, ask the human for it before drafting CV edit suggestions."
      : "When drafting CV edit suggestions, preserve factual claims and keep drafts local until approval.",
    warnings.some((item) => item.key.startsWith("cover_letter."))
      ? "If the cover-letter template is missing, ask the human for it or keep cover letters manual."
      : "Draft cover letters only when the configured policy and threshold allow it.",
    "Do not send emails, LinkedIn messages, CVs, cover letters, or applications from MCP tools."
  ];
  const nextAction =
    blockingTodos[0]?.suggestedAction ??
    warnings[0]?.suggestedAction ??
    "Run the daily job-search loop and create approval-gated suggestions for high-fit opportunities.";
  const suggestedPrompt = [
    "Use oXRM as the local source of truth for my job search.",
    "Read the setup, playbook, todos, warnings, sources, views, and today's queue.",
    blockingTodos.length > 0
      ? "List blocking setup todos first and ask me for the missing human-owned information."
      : "Run the daily review: inspect sources, job postings, job fits, applications, and follow-ups due.",
    "Draft only. Do not send, upload, apply, or claim any external action happened unless I confirm it."
  ].join("\n");

  return {
    configured: blockingTodos.length === 0,
    readinessScore,
    todos: allTodos,
    warnings,
    agentDirections,
    nextAction,
    suggestedPrompt
  };
}

function summarizeRelationship(
  relationship: {
    relationshipType?: { label?: string | null; inverseLabel?: string | null } | null;
    sourceRecord?: { displayName: string } | null;
    targetRecord?: { displayName: string } | null;
  },
  direction: "source" | "target"
) {
  const label =
    direction === "source"
      ? relationship.relationshipType?.label
      : relationship.relationshipType?.inverseLabel ?? relationship.relationshipType?.label;
  const other = direction === "source" ? relationship.targetRecord?.displayName : relationship.sourceRecord?.displayName;
  return [label, other].filter(Boolean).join(" ");
}

function toXrmViewRow(record: {
  id: string;
  externalKey: string | null;
  displayName: string;
  fields: unknown;
  status: string;
  source: string | null;
  createdAt: Date;
  updatedAt: Date;
  objectType?: { slug: string; label: string; templateKey?: string | null } | null;
  sourceRelationships?: Array<{
    sourceRecordId: string;
    targetRecordId: string;
    relationshipType?: { label?: string | null; inverseLabel?: string | null } | null;
    targetRecord?: { displayName: string } | null;
  }>;
  targetRelationships?: Array<{
    sourceRecordId: string;
    targetRecordId: string;
    relationshipType?: { label?: string | null; inverseLabel?: string | null } | null;
    sourceRecord?: { displayName: string } | null;
  }>;
  tasks?: unknown[];
  activities?: unknown[];
}) {
  const fields = jsonObject(record.fields);
  const sourceRelationships = record.sourceRelationships ?? [];
  const targetRelationships = record.targetRelationships ?? [];
  const relationshipSummary = [
    ...sourceRelationships.map((relationship) => summarizeRelationship(relationship, "source")),
    ...targetRelationships.map((relationship) => summarizeRelationship(relationship, "target"))
  ]
    .filter(Boolean)
    .join(" · ");

  return {
    ...fields,
    _links: {
      self: {
        kind: "record",
        id: record.id,
        objectType: record.objectType?.slug
      }
    },
    id: record.id,
    objectType: record.objectType?.slug,
    objectTypeLabel: record.objectType?.label,
    templateKey: record.objectType?.templateKey,
    displayName: record.displayName,
    externalKey: record.externalKey,
    fields,
    status: typeof fields["status"] === "string" && fields["status"] ? fields["status"] : record.status,
    source: record.source,
    taskCount: record.tasks?.length ?? 0,
    eventCount: record.activities?.length ?? 0,
    relationshipCount: sourceRelationships.length + targetRelationships.length,
    sourceRelationshipCount: sourceRelationships.length,
    targetRelationshipCount: targetRelationships.length,
    relationshipSummary,
    createdAt: record.createdAt,
    updatedAt: record.updatedAt
  };
}

function withLegacyViewLink<T extends { id: string }>(row: T, kind: LegacyViewObjectType) {
  return {
    ...row,
    _links: {
      self: {
        kind,
        id: row.id
      }
    }
  };
}

function normalizeDomain(value: string | undefined) {
  const compacted = compactText(value)?.toLowerCase();
  if (!compacted) {
    return undefined;
  }
  return compacted.replace(/^https?:\/\//, "").replace(/^www\./, "").split("/")[0]?.replace(/\.$/, "") || undefined;
}

function normalizeUrl(value: string | undefined) {
  const compacted = compactText(value);
  if (!compacted) {
    return undefined;
  }
  return compacted.replace(/\/+$/, "").toLowerCase();
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}

function addDays(date: Date, days: number) {
  return new Date(date.getTime() + days * 24 * 60 * 60 * 1000);
}

function buildXrmSearchText(input: { displayName: string; fields?: Record<string, unknown>; externalKey?: string | undefined }) {
  const fieldText = Object.values(input.fields ?? {})
    .filter((value) => typeof value === "string" || typeof value === "number" || typeof value === "boolean")
    .map(String)
    .join(" ");
  return compactText([input.displayName, input.externalKey, fieldText].filter(Boolean).join(" "))?.toLowerCase() ?? "";
}

function displayNameFromFields(fields: Record<string, unknown>, displayField: string, fallback: string | undefined) {
  const value = fields[displayField];
  if (typeof value === "string" || typeof value === "number" || typeof value === "boolean") {
    return compactText(String(value)) ?? fallback ?? "Untitled record";
  }
  return fallback ?? "Untitled record";
}

function queryRows<T>(result: unknown): T[] {
  if (Array.isArray(result)) {
    return result as T[];
  }
  if (isRecord(result) && Array.isArray(result["rows"])) {
    return result["rows"] as T[];
  }
  return [];
}

function mergeOutreachMetadata(activityInput: NonNullable<OutreachEventInput["activity"]>) {
  const metadata: Record<string, unknown> = isRecord(activityInput.metadata) ? { ...activityInput.metadata } : {};
  for (const key of [
    "noteStatus",
    "proposedNote",
    "linkedinResult",
    "sourceQuery",
    "searchPage",
    "auditDirectory",
    "rowText",
    "profileUrl"
  ] as const) {
    if (activityInput[key] !== undefined) {
      metadata[key] = activityInput[key];
    }
  }
  return metadata;
}

function outreachTaskDefaults(activityType: string) {
  switch (activityType) {
    case "connection_sent":
    case "connection_request_sent":
      return { kind: "acceptance-check", titlePrefix: "Check acceptance", type: "follow_up" as const, dueInDays: 5 };
    case "connection_accepted":
      return { kind: "first-message-approval", titlePrefix: "Approve first message", type: "approval" as const, dueInDays: 0 };
    case "message_received":
    case "email_received":
      return { kind: "reply-approval", titlePrefix: "Review reply", type: "approval" as const, dueInDays: 0 };
    case "follow_up_due":
      return { kind: "follow-up", titlePrefix: "Follow up", type: "follow_up" as const, dueInDays: 0 };
    default:
      return undefined;
  }
}

async function upsertOutreachNextActionTask(
  tx: Tx,
  input: {
    config: OutreachEventInput["nextActionTask"];
    activityType: string;
    lead: typeof leads.$inferSelect;
    personId?: string | null | undefined;
    companyId?: string | null | undefined;
    assignmentId?: string | null | undefined;
    ownerAgentId?: string | null | undefined;
    priority: number;
    occurredAt: Date;
    assignmentNextActionAt?: Date | null | undefined;
    profileKey: string;
  }
) {
  if (input.config === false || input.config?.create === false) {
    return undefined;
  }

  const defaults = outreachTaskDefaults(input.activityType);
  if (!defaults && !input.config) {
    return undefined;
  }

  const config = input.config || undefined;
  const dueAt =
    config?.dueAt !== undefined
      ? new Date(config.dueAt)
      : input.assignmentNextActionAt ?? addDays(input.occurredAt, config?.dueInDays ?? defaults?.dueInDays ?? 0);
  const kind = defaults?.kind ?? "next-action";
  const title = config?.title ?? `${defaults?.titlePrefix ?? "Next action"}: ${input.lead.fullName}`;
  const taskType = config?.type ?? defaults?.type ?? "follow_up";
  const taskStatus = config?.status ?? "open";
  const priority = config?.priority ?? input.priority;
  const ownerAgentId = config?.ownerAgentId ?? input.ownerAgentId ?? undefined;
  const idempotencyKey = config?.idempotencyKey ?? `outreach:${input.profileKey}:${kind}`;
  const metadata = {
    source: "outreach-event",
    activityType: input.activityType,
    nextActionKind: kind,
    ...(config?.metadata ?? {})
  };

  const [task] = await tx
    .insert(tasks)
    .values({
      title,
      description: config?.description,
      type: taskType,
      status: taskStatus,
      priority,
      dueAt,
      ownerAgentId,
      personId: input.personId ?? undefined,
      companyId: input.companyId ?? undefined,
      leadId: input.lead.id,
      assignmentId: input.assignmentId ?? undefined,
      idempotencyKey,
      metadata
    })
    .onConflictDoUpdate({
      target: tasks.idempotencyKey,
      set: {
        title,
        description: config?.description,
        type: taskType,
        status: taskStatus,
        priority,
        dueAt,
        ownerAgentId,
        personId: input.personId ?? undefined,
        companyId: input.companyId ?? undefined,
        leadId: input.lead.id,
        assignmentId: input.assignmentId ?? undefined,
        metadata,
        updatedAt: new Date()
      }
    })
    .returning();

  return task;
}

function firstMatch(text: string, patterns: RegExp[]) {
  for (const pattern of patterns) {
    const match = text.match(pattern);
    const value = match?.[1]?.trim();
    if (value) {
      return value;
    }
  }
  return undefined;
}

function parseLegacyOutreachBody(body: string | null | undefined, externalUrl: string | null | undefined) {
  const raw = body?.trim();
  if (!raw) {
    return undefined;
  }

  const linkedinResult = firstMatch(raw, [
    /linkedin(?: result)?:\s*([^\n]+)/i,
    /result:\s*([^\n]+)/i,
    /\b(native_[a-z0-9_]+|textarea_not_found|verified_pending|pending)\b/i
  ]);
  const sourceQuery = firstMatch(raw, [/source query:\s*([^\n]+)/i, /query:\s*([^\n]+)/i]);
  const searchPageText = firstMatch(raw, [/search page:\s*(\d+)/i, /page:\s*(\d+)/i]);
  const auditDirectory = firstMatch(raw, [/audit directory:\s*([^\n]+)/i, /audit:\s*([^\n]+)/i, /(\/[^\s]+(?:audit|crawler|connect)[^\s]*)/i]);
  const rowText = firstMatch(raw, [/row text:\s*([\s\S]+)/i]);
  const profileUrl = normalizeUrl(
    externalUrl ??
      firstMatch(raw, [/(https?:\/\/(?:www\.)?linkedin\.com\/in\/[^\s,)]+)/i, /profile(?: url)?:\s*([^\n]+)/i])
  );
  const lower = raw.toLowerCase();
  const noteStatus = lower.includes("no note")
    ? "no_note"
    : lower.includes("confirmed_sent") || lower.includes("note confirmed") || lower.includes("note sent")
      ? "confirmed_sent"
      : "unconfirmed";

  return {
    noteStatus,
    proposedNote: noteStatus === "confirmed_sent" || noteStatus === "no_note" ? undefined : raw,
    linkedinResult,
    sourceQuery,
    searchPage: searchPageText ? Number(searchPageText) : undefined,
    auditDirectory,
    rowText,
    profileUrl,
    originalBody: raw
  };
}

function splitName(fullName: string) {
  const parts = compactText(fullName)?.split(" ") ?? [];
  if (parts.length <= 1) {
    return { firstName: parts[0], lastName: undefined };
  }
  return {
    firstName: parts[0],
    lastName: parts.slice(1).join(" ")
  };
}

async function upsertCompany(tx: Tx, input: LeadInput) {
  const explicitDomain = normalizeDomain(input.companyDomain ?? input.website);
  const inferredDomain = emailDomain(input.email);
  const domain = explicitDomain ?? inferredDomain;
  const companyName = compactText(input.company) ?? (domain ? domain.split(".")[0] : undefined);
  const normalizedName = normalizeName(companyName);

  let company =
    domain !== undefined
      ? (await tx.query.companyDomains.findFirst({
          where: eq(companyDomains.domain, domain),
          with: { company: true }
        }))?.company
      : undefined;

  if (!company && normalizedName) {
    company = await tx.query.companies.findFirst({ where: eq(companies.normalizedName, normalizedName) });
  }

  if (!company && companyName && normalizedName) {
    [company] = await tx
      .insert(companies)
      .values({
        name: companyName,
        normalizedName,
        website: input.website,
        primaryDomain: domain,
        industry: input.industry,
        size: input.companySize,
        location: input.location,
        source: input.source,
        customFields: input.customFields ?? {}
      })
      .returning();
  } else if (company) {
    [company] = await tx
      .update(companies)
      .set({
        name: companyName ?? company.name,
        website: input.website ?? company.website,
        primaryDomain: company.primaryDomain ?? domain,
        industry: input.industry ?? company.industry,
        size: input.companySize ?? company.size,
        location: input.location ?? company.location,
        source: input.source ?? company.source,
        updatedAt: new Date()
      })
      .where(eq(companies.id, company.id))
      .returning();
  }

  if (company && domain) {
    await tx
      .insert(companyDomains)
      .values({
        companyId: company.id,
        domain,
        isPrimary: company.primaryDomain === domain || !company.primaryDomain,
        source: input.source
      })
      .onConflictDoNothing();
  }

  return company;
}

async function resolvePerson(tx: Tx, input: LeadInput, companyId: string | undefined) {
  const normalizedEmail = normalizeEmail(input.email);
  const linkedinUrl = normalizeUrl(input.linkedinUrl);
  const salesnavUrl = normalizeUrl(input.salesnavUrl);
  const normalizedFullName = normalizeName(input.fullName) ?? input.fullName.toLowerCase();
  const names = splitName(input.fullName);

  let person =
    normalizedEmail !== undefined
      ? (await tx.query.emailAddresses.findFirst({
          where: eq(emailAddresses.normalizedEmail, normalizedEmail),
          with: { person: true }
        }))?.person
      : undefined;

  if (!person && linkedinUrl) {
    person = (await tx.query.externalIdentities.findFirst({
      where: and(eq(externalIdentities.provider, "linkedin"), eq(externalIdentities.normalizedValue, linkedinUrl)),
      with: { person: true }
    }))?.person;
  }

  if (!person && salesnavUrl) {
    person = (await tx.query.externalIdentities.findFirst({
      where: and(eq(externalIdentities.provider, "salesnav"), eq(externalIdentities.normalizedValue, salesnavUrl)),
      with: { person: true }
    }))?.person;
  }

  if (!person && companyId) {
    person = await tx.query.people.findFirst({
      where: and(eq(people.normalizedFullName, normalizedFullName), eq(people.companyId, companyId))
    });
  }

  if (!person) {
    [person] = await tx
      .insert(people)
      .values({
        fullName: compactText(input.fullName) ?? input.fullName,
        normalizedFullName,
        firstName: compactText(input.firstName) ?? names.firstName,
        lastName: compactText(input.lastName) ?? names.lastName,
        title: input.title,
        location: input.location,
        timezone: input.timezone,
        seniority: input.seniority,
        department: input.department,
        companyId,
        source: input.source,
        customFields: input.customFields ?? {}
      })
      .returning();
  } else {
    [person] = await tx
      .update(people)
      .set({
        fullName: compactText(input.fullName) ?? person.fullName,
        normalizedFullName,
        firstName: compactText(input.firstName) ?? person.firstName ?? names.firstName,
        lastName: compactText(input.lastName) ?? person.lastName ?? names.lastName,
        title: input.title ?? person.title,
        location: input.location ?? person.location,
        timezone: input.timezone ?? person.timezone,
        seniority: input.seniority ?? person.seniority,
        department: input.department ?? person.department,
        companyId: companyId ?? person.companyId,
        source: input.source ?? person.source,
        updatedAt: new Date()
      })
      .where(eq(people.id, person.id))
      .returning();
  }

  if (!person) {
    throw new Error("Failed to resolve person identity");
  }

  if (normalizedEmail) {
    await tx
      .insert(emailAddresses)
      .values({
        personId: person.id,
        companyId,
        email: compactText(input.email) ?? normalizedEmail,
        normalizedEmail,
        domain: emailDomain(input.email) ?? "",
        isPrimary: true,
        source: input.source
      })
      .onConflictDoUpdate({
        target: emailAddresses.normalizedEmail,
        set: {
          personId: person.id,
          companyId,
          updatedAt: new Date()
        }
      });
  }

  for (const identity of [
    { provider: "linkedin" as const, value: linkedinUrl, url: input.linkedinUrl },
    { provider: "salesnav" as const, value: salesnavUrl, url: input.salesnavUrl },
    { provider: "email" as const, value: normalizedEmail, externalId: normalizedEmail }
  ]) {
    if (!identity.value) {
      continue;
    }
    await tx
      .insert(externalIdentities)
      .values({
        provider: identity.provider,
        subjectType: "person",
        personId: person.id,
        externalId: identity.externalId,
        externalUrl: identity.url,
        normalizedValue: identity.value,
        source: input.source
      })
      .onConflictDoUpdate({
        target: [externalIdentities.provider, externalIdentities.normalizedValue],
        set: {
          personId: person.id,
          updatedAt: new Date()
        }
      });
  }

  return person;
}

async function upsertLeadRecord(tx: Tx, input: LeadInput) {
  const company = await upsertCompany(tx, input);
  const person = await resolvePerson(tx, input, company?.id);
  const normalizedEmail = normalizeEmail(input.email);
  const linkedinUrl = normalizeUrl(input.linkedinUrl);
  const salesnavUrl = normalizeUrl(input.salesnavUrl);

  let lead =
    (await tx.query.leads.findFirst({ where: eq(leads.personId, person.id) })) ??
    (linkedinUrl ? await tx.query.leads.findFirst({ where: eq(leads.linkedinUrl, linkedinUrl) }) : undefined) ??
    (salesnavUrl ? await tx.query.leads.findFirst({ where: eq(leads.salesnavUrl, salesnavUrl) }) : undefined) ??
    (normalizedEmail ? await tx.query.leads.findFirst({ where: eq(leads.email, normalizedEmail) }) : undefined);

  const leadValues = {
    personId: person.id,
    companyId: company?.id,
    fullName: compactText(input.fullName) ?? input.fullName,
    company: company?.name ?? compactText(input.company),
    title: input.title,
    linkedinUrl,
    salesnavUrl,
    email: normalizedEmail,
    phone: input.phone,
    location: input.location,
    source: input.source,
    ownerAgentId: input.ownerAgentId,
    notes: input.notes,
    customFields: input.customFields ?? {},
    updatedAt: new Date()
  };

  if (lead) {
    [lead] = await tx.update(leads).set(leadValues).where(eq(leads.id, lead.id)).returning();
  } else {
    [lead] = await tx
      .insert(leads)
      .values({
        ...leadValues,
        updatedAt: undefined
      })
      .returning();
  }

  if (!lead) {
    throw new Error("Failed to create or update lead");
  }

  await tx
    .insert(leadRecords)
    .values({
      leadId: lead.id,
      personId: person.id,
      companyId: company?.id,
      source: input.source,
      ownerAgentId: input.ownerAgentId,
      customFields: input.customFields ?? {}
    })
    .onConflictDoUpdate({
      target: leadRecords.leadId,
      set: {
        personId: person.id,
        companyId: company?.id,
        source: input.source,
        ownerAgentId: input.ownerAgentId,
        updatedAt: new Date()
      }
    });

  await tx
    .update(externalIdentities)
    .set({ leadId: lead.id, updatedAt: new Date() })
    .where(eq(externalIdentities.personId, person.id));

  return { lead, person, company };
}

async function resolveActivityLinks(tx: Tx, input: ActivityInput) {
  let leadId = input.leadId;
  let personId = input.personId;
  let companyId = input.companyId;
  let taskId = input.taskId;
  let xrmRecordId = input.xrmRecordId;

  if (input.lead) {
    const resolved = await upsertLeadRecord(tx, input.lead);
    leadId = resolved.lead.id;
    personId = personId ?? resolved.person.id;
    companyId = companyId ?? resolved.company?.id;
  }

  if (input.assignmentId && !leadId) {
    const assignment = await tx.query.assignments.findFirst({ where: eq(assignments.id, input.assignmentId) });
    leadId = assignment?.leadId;
  }

  if (taskId && (!leadId || !personId || !companyId)) {
    const task = await tx.query.tasks.findFirst({ where: eq(tasks.id, taskId) });
    leadId = leadId ?? task?.leadId ?? undefined;
    personId = personId ?? task?.personId ?? undefined;
    companyId = companyId ?? task?.companyId ?? undefined;
    xrmRecordId = xrmRecordId ?? task?.xrmRecordId ?? undefined;
  }

  if (xrmRecordId && (!leadId || !personId || !companyId)) {
    const record = await tx.query.xrmRecords.findFirst({ where: eq(xrmRecords.id, xrmRecordId) });
    if (record?.legacyEntityType === "lead") {
      leadId = leadId ?? record.legacyEntityId ?? undefined;
    }
    if (record?.legacyEntityType === "person") {
      personId = personId ?? record.legacyEntityId ?? undefined;
    }
    if (record?.legacyEntityType === "company") {
      companyId = companyId ?? record.legacyEntityId ?? undefined;
    }
  }

  if (leadId && (!personId || !companyId)) {
    const lead = await tx.query.leads.findFirst({ where: eq(leads.id, leadId) });
    personId = personId ?? lead?.personId ?? undefined;
    companyId = companyId ?? lead?.companyId ?? undefined;
  }

  if (personId && !companyId) {
    const person = await tx.query.people.findFirst({ where: eq(people.id, personId) });
    companyId = person?.companyId ?? undefined;
  }

  return { leadId, personId, companyId, taskId, xrmRecordId };
}

export function createCrmServices({ db, backupsRequired = false }: ServiceContext) {
  return {
    async health() {
      const backup = await this.getBackupHealth();
      return {
        status: backup.degraded ? "degraded" : "ok",
        service: "oxrm-api",
        product: {
          name: OXRM_PRODUCT_NAME,
          slug: OXRM_PRODUCT_SLUG,
          version: OXRM_PRODUCT_VERSION
        },
        deployment: oxrmDeploymentInfoFromEnv(process.env),
        backup
      };
    },

    async listXrmObjectTypes(input: { active?: boolean | undefined; templateKey?: string | undefined; limit?: number | undefined } = {}) {
      const conditions = [
        input.active === undefined ? undefined : eq(xrmObjectTypes.active, input.active),
        input.templateKey ? eq(xrmObjectTypes.templateKey, input.templateKey) : undefined
      ].filter((condition): condition is NonNullable<typeof condition> => condition !== undefined);

      return db.query.xrmObjectTypes.findMany({
        where: conditions.length > 0 ? and(...conditions) : undefined,
        with: { fields: true, fieldMappings: { with: { semanticField: true } } },
        orderBy: [desc(xrmObjectTypes.system), desc(xrmObjectTypes.updatedAt)],
        limit: input.limit ?? 100
      });
    },

    async getXrmObjectType(slugOrId: string) {
      return db.query.xrmObjectTypes.findFirst({
        where: uuidPattern.test(slugOrId) ? eq(xrmObjectTypes.id, slugOrId) : eq(xrmObjectTypes.slug, slugOrId),
        with: { fields: true, fieldMappings: { with: { semanticField: true } } }
      });
    },

    async createXrmObjectType(input: unknown) {
      const parsed = createXrmObjectTypeSchema.parse(input);
      return db.transaction(async (tx) => {
        const [objectType] = await tx
          .insert(xrmObjectTypes)
          .values({
            slug: parsed.slug,
            label: parsed.label,
            pluralLabel: parsed.pluralLabel ?? `${parsed.label}s`,
            icon: parsed.icon,
            displayField: parsed.displayField,
            description: parsed.description,
            templateKey: parsed.templateKey,
            system: parsed.system,
            active: parsed.active,
            metadata: parsed.metadata ?? {}
          })
          .onConflictDoUpdate({
            target: xrmObjectTypes.slug,
            set: {
              label: parsed.label,
              pluralLabel: parsed.pluralLabel ?? `${parsed.label}s`,
              icon: parsed.icon,
              displayField: parsed.displayField,
              description: parsed.description,
              templateKey: parsed.templateKey,
              system: parsed.system,
              active: parsed.active,
              metadata: parsed.metadata ?? {},
              updatedAt: new Date()
            }
          })
          .returning();

        if (!objectType) {
          throw new Error("xrm_object_type_upsert_failed");
        }

        for (const field of parsed.fields) {
          await tx
            .insert(xrmFieldDefinitions)
            .values({
              objectTypeId: objectType.id,
              key: field.key,
              label: field.label,
              dataType: field.dataType,
              required: field.required,
              indexed: field.indexed,
              searchable: field.searchable,
              displayOrder: field.displayOrder,
              summaryRank: field.summaryRank ?? null,
              isPrimary: field.isPrimary,
              options: field.options,
              config: field.config ?? {}
            })
            .onConflictDoUpdate({
              target: [xrmFieldDefinitions.objectTypeId, xrmFieldDefinitions.key],
              set: {
                label: field.label,
                dataType: field.dataType,
                required: field.required,
                indexed: field.indexed,
                searchable: field.searchable,
                displayOrder: field.displayOrder,
                summaryRank: field.summaryRank ?? null,
                isPrimary: field.isPrimary,
                options: field.options,
                config: field.config ?? {},
                updatedAt: new Date()
              }
            });
        }

        return tx.query.xrmObjectTypes.findFirst({
          where: eq(xrmObjectTypes.id, objectType.id),
          with: { fields: true }
        });
      });
    },

    async updateXrmObjectType(slugOrId: string, input: unknown) {
      const existing = await this.getXrmObjectType(slugOrId);
      if (!existing) {
        return undefined;
      }
      const parsed = updateXrmObjectTypeSchema.parse(input);
      const [updated] = await db
        .update(xrmObjectTypes)
        .set({
          slug: parsed.slug,
          label: parsed.label,
          pluralLabel: parsed.pluralLabel,
          icon: parsed.icon,
          displayField: parsed.displayField,
          description: parsed.description,
          templateKey: parsed.templateKey,
          system: parsed.system,
          active: parsed.active,
          metadata: parsed.metadata,
          updatedAt: new Date()
        })
        .where(eq(xrmObjectTypes.id, existing.id))
        .returning();
      return updated;
    },

    async upsertXrmRecord(input: unknown) {
      const parsed = upsertXrmRecordSchema.parse(input);
      return db.transaction(async (tx) => {
        const objectType = await tx.query.xrmObjectTypes.findFirst({ where: eq(xrmObjectTypes.slug, parsed.objectType) });
        if (!objectType) {
          throw new Error(`xrm_object_type_not_found:${parsed.objectType}`);
        }

        const displayName = displayNameFromFields(parsed.fields, objectType.displayField, parsed.displayName ?? parsed.externalKey);
        const searchText = buildXrmSearchText({ displayName, fields: parsed.fields, externalKey: parsed.externalKey });
        const existing =
          parsed.recordId
            ? await tx.query.xrmRecords.findFirst({ where: eq(xrmRecords.id, parsed.recordId) })
            : parsed.externalKey
              ? await tx.query.xrmRecords.findFirst({
                  where: and(eq(xrmRecords.objectTypeId, objectType.id), eq(xrmRecords.externalKey, parsed.externalKey))
                })
              : undefined;

        if (existing) {
          const [updated] = await tx
            .update(xrmRecords)
            .set({
              externalKey: parsed.externalKey,
              displayName,
              fields: parsed.fields,
              searchText,
              status: parsed.status,
              source: parsed.source,
              ownerAgentId: parsed.ownerAgentId,
              legacyEntityType: parsed.legacyEntityType,
              legacyEntityId: parsed.legacyEntityId,
              metadata: parsed.metadata ?? {},
              deletedAt: null,
              updatedAt: new Date()
            })
            .where(eq(xrmRecords.id, existing.id))
            .returning();
          return updated;
        }

        const [created] = await tx
          .insert(xrmRecords)
          .values({
            objectTypeId: objectType.id,
            externalKey: parsed.externalKey,
            displayName,
            fields: parsed.fields,
            searchText,
            status: parsed.status,
            source: parsed.source,
            ownerAgentId: parsed.ownerAgentId,
            legacyEntityType: parsed.legacyEntityType,
            legacyEntityId: parsed.legacyEntityId,
            metadata: parsed.metadata ?? {}
          })
          .returning();
        return created;
      });
    },

    async getXrmRecord(id: string) {
      return db.query.xrmRecords.findFirst({
        where: eq(xrmRecords.id, id),
        with: {
          objectType: { with: { fields: true, fieldMappings: { with: { semanticField: true } } } },
          sourceRelationships: { with: { relationshipType: true, targetRecord: { with: { objectType: true } } } },
          targetRelationships: { with: { relationshipType: true, sourceRecord: { with: { objectType: true } } } },
          files: true,
          tasks: true,
          activities: true
        }
      });
    },

    async searchXrmRecords(input: unknown = {}) {
      const parsed = searchXrmRecordsSchema.parse(input);
      const objectType = parsed.objectType
        ? await db.query.xrmObjectTypes.findFirst({ where: eq(xrmObjectTypes.slug, parsed.objectType) })
        : undefined;
      if (parsed.objectType && !objectType) {
        return [];
      }
      const conditions = [
        objectType ? eq(xrmRecords.objectTypeId, objectType.id) : undefined,
        parsed.includeDeleted ? undefined : isNull(xrmRecords.deletedAt),
        parsed.query
          ? or(ilike(xrmRecords.searchText, `%${parsed.query}%`), ilike(xrmRecords.displayName, `%${parsed.query}%`))
          : undefined
      ].filter((condition): condition is NonNullable<typeof condition> => condition !== undefined);

      return db.query.xrmRecords.findMany({
        where: conditions.length > 0 ? and(...conditions) : undefined,
        with: { objectType: true },
        orderBy: [desc(xrmRecords.updatedAt)],
        limit: parsed.limit
      });
    },

    async getJobSearchSetup() {
      const [playbooks, profiles, sources, timers, blueprints, views] = await Promise.all([
        this.searchXrmRecords({ objectType: "operator_playbook", limit: 200 }),
        this.searchXrmRecords({ objectType: "job_search_profile", limit: 200 }),
        this.searchXrmRecords({ objectType: "source_config", limit: 200 }),
        this.searchXrmRecords({ objectType: "automation_timer", limit: 200 }),
        this.searchXrmRecords({ objectType: "action_blueprint", limit: 200 }),
        this.listViews({ templateKey: "job_search", limit: 200 })
      ]);
      const jobSearchSetupOnly = (record: { externalKey?: string | null; metadata?: unknown; source?: string | null }) =>
        record.externalKey?.startsWith("job-search:setup:") ||
        record.externalKey?.startsWith("job-search:source:") ||
        record.externalKey?.startsWith("job-search:timer:") ||
        record.externalKey?.startsWith("job-search:blueprint:") ||
        record.externalKey?.startsWith("job-search:profile:") ||
        record.externalKey === "job-search:playbook:generated" ||
        record.externalKey === "job-search:playbook:start" ||
        record.source === "job-search-setup" ||
        jsonObject(record.metadata)["source"] === "job-search-setup";
      const setupFirst = (record: { externalKey?: string | null }) => (record.externalKey?.startsWith("job-search:setup:") ? 0 : 1);
      const jobPlaybooks = playbooks.filter(jobSearchSetupOnly).sort((left, right) => setupFirst(left) - setupFirst(right));
      const jobProfiles = profiles.filter(jobSearchSetupOnly).sort((left, right) => setupFirst(left) - setupFirst(right));
      const jobSources = sources.filter(jobSearchSetupOnly).sort((left, right) => setupFirst(left) - setupFirst(right));
      const jobTimers = timers.filter(jobSearchSetupOnly).sort((left, right) => setupFirst(left) - setupFirst(right));
      const jobBlueprints = blueprints.filter(jobSearchSetupOnly).sort((left, right) => setupFirst(left) - setupFirst(right));
      const playbook = jobPlaybooks.find((record) => record.externalKey === "job-search:playbook:generated") ?? jobPlaybooks[0];
      const profile =
        jobProfiles.find((record) => record.externalKey === "job-search:setup:profile:active") ??
        jobProfiles.find((record) => xrmField(record, "status").toLowerCase() === "active") ??
        jobProfiles[0];
      const findBlueprint = (...aliases: string[]) => jobBlueprints.find((record) => matchesJobSearchBlueprint(record, aliases));
      const normalizedInput = defaultJobSearchSetup();
      const playbookText = xrmField(playbook, "playbookBody") || buildJobSearchSetupPlaybook(normalizedInput);
      const agentPrompt = xrmField(playbook, "agentInstructions") || buildJobSearchAgentPrompt(normalizedInput);
      const gaps = jobSearchSetupGaps({ sources: jobSources, timers: jobTimers, blueprints: jobBlueprints, playbook, profile });
      const readiness = buildJobSearchSetupReadiness({
        sources: jobSources,
        timers: jobTimers,
        blueprints: jobBlueprints,
        views,
        playbook,
        profile
      });

      return {
        configured: readiness.configured,
        templateKey: "job_search",
        profile: profile ?? null,
        sources: jobSources,
        timers: jobTimers,
        blueprints: jobBlueprints,
        actions: jobBlueprints,
        views,
        cvStrategy: findBlueprint("cv-editor", "create-application-packet", "cv version", "cv_variant", "cv variant") ?? null,
        coverLetterStrategy: findBlueprint("cover-letter", "cover letter", "create-application-packet") ?? null,
        fitRubric: findBlueprint("fit-rubric", "rate-fit", "rate job fit", "calculate job fit") ?? null,
        followUpStrategy: findBlueprint("follow-up", "follow up") ?? null,
        playbookText,
        agentPrompt,
        gaps,
        readinessScore: readiness.readinessScore,
        todos: readiness.todos,
        warnings: readiness.warnings,
        agentDirections: readiness.agentDirections,
        nextAction: readiness.nextAction,
        suggestedPrompt: readiness.suggestedPrompt,
        nextSteps: [
          "Add or verify sources.",
          "Confirm CV and cover letter templates.",
          "Run fit scoring for fresh postings.",
          "Review high-fit suggestions.",
          "Draft only, then wait for human approval before external action."
        ]
      };
    },

    async listJobSearchActions() {
      const setup = await this.getJobSearchSetup();
      const seen = new Set<string>();
      return setup.blueprints
        .filter((record) => xrmField(record, "status", record.status) !== "archived")
        .filter((record) => {
          const key = jobSearchActionIdentity(record);
          if (!key || seen.has(key)) {
            return false;
          }
          seen.add(key);
          return true;
        })
        .sort((left, right) => jobSearchActionIdentity(left).localeCompare(jobSearchActionIdentity(right)));
    },

    async getJobSearchAction(actionKey: string) {
      const actions = await this.listJobSearchActions();
      const action = actions.find((record) => matchesActionKey(record, actionKey) || matchesJobSearchBlueprint(record, [actionKey]));
      if (!action) {
        throw serviceError("job_search_action_not_found", 404, "job_search_action_not_found");
      }
      return action;
    },

    async getJobSearchSetupNext() {
      const setup = await this.getJobSearchSetup();
      return {
        configured: setup.configured,
        readinessScore: setup.readinessScore,
        nextAction: setup.nextAction,
        todos: setup.todos,
        warnings: setup.warnings,
        agentDirections: setup.agentDirections,
        suggestedPrompt: setup.suggestedPrompt,
        commands: [
          "./oxrm cli setup:job-search:get",
          "./oxrm cli mcp:read oxrm://setup/job-search",
          "./oxrm cli mcp:read oxrm://playbook/job-search",
          "./oxrm cli mcp:read crm://queue/today"
        ]
      };
    },

    async getJobSearchProfile() {
      const setup = await this.getJobSearchSetup();
      return setup.profile;
    },

    async getJobSearchDailyContract() {
      const [setup, sourceInbox, jobs, fits, applications, packets, suggestions] = await Promise.all([
        this.getJobSearchSetup(),
        this.runView({ key: "job_search.source_inbox", limit: 50 }).catch(() => null),
        this.runView({ key: "job_search.jobs", limit: 50 }).catch(() => null),
        this.runView({ key: "job_search.job_fits", limit: 50 }).catch(() => null),
        this.runView({ key: "job_search.applications", limit: 50 }).catch(() => null),
        this.runView({ key: "job_search.application_packets", limit: 50 }).catch(() => null),
        this.runView({ key: "job_search.action_suggestions", limit: 50 }).catch(() => null)
      ]);

      return {
        profile: setup.profile,
        readiness: {
          configured: setup.configured,
          score: setup.readinessScore,
          nextAction: setup.nextAction,
          todos: setup.todos,
          warnings: setup.warnings
        },
        dailyLoop: [
          "Read job_search.source_inbox.",
          "Dedupe each raw_job_signal before creating or updating a job.",
          "Promote only canonical postings to job records.",
          "Create or update job_fit records with currentFitRate, pushableFitRate, evidence, and reasonNotHigher.",
          "For high-fit jobs, prepare application_packet drafts linked to job, application, CV, cover letter, contact, and fit.",
          "Ask the human before external applications, uploads, emails, or recruiter messages.",
          "Record confirmed external actions in the application communication ledger."
        ],
        views: {
          sourceInbox,
          jobs,
          fits,
          applications,
          packets,
          suggestions
        },
        mcpTools: [
          "job_search.ingest_raw_signal",
          "job_search.list_source_inbox",
          "job_search.check_duplicate",
          "job_search.promote_signal_to_job",
          "job_search.suggest_application_channel",
          "job_search.prepare_application_packet",
          "job_search.get_application_ledger",
          "job_search.list_actions",
          "job_search.get_action",
          "job_search.record_application_event",
          "job_search.get_action_queue",
          "job_search.propose_action",
          "job_search.approve_action",
          "job_search.reject_action",
          "job_search.run_local_action",
          "job_search.record_action_result"
        ],
        hardRules: [
          "Do not send, upload, apply, or message externally from oXRM tools.",
          "Do not invent CV claims, cover-letter facts, recruiter replies, or application submissions.",
          "Use job_search.propose_action before work that needs a decision.",
          "Use job_search.approve_action or job_search.reject_action to record the human decision.",
          "Use job_search.run_local_action only for dry-run, draft-only, or local-only work.",
          "Use job_search.record_action_result for external outcomes only after prior approval, human confirmation, and proof/reference."
        ]
      };
    },

    async listJobSearchSourceInbox(input: unknown = {}) {
      const parsed = jobSearchSourceInboxListSchema.parse(input);
      const records = await this.searchXrmRecords({
        objectType: "raw_job_signal",
        query: parsed.query,
        limit: Math.max(parsed.limit, 100)
      });
      const filtered = parsed.status ? records.filter((record) => xrmField(record, "status") === parsed.status) : records;
      return filtered.slice(0, parsed.limit);
    },

    async checkJobSearchDuplicate(input: unknown = {}) {
      const parsed = jobSearchDuplicateCheckSchema.parse(input);
      const job = parsed.jobId ? await this.getXrmRecord(parsed.jobId) : undefined;
      const title = firstNonEmpty(parsed.title, xrmField(job, "title"), xrmField(job, "role"));
      const company = firstNonEmpty(parsed.company, xrmField(job, "company"));
      const location = firstNonEmpty(parsed.location, xrmField(job, "location"));
      const url = firstNonEmpty(parsed.url, xrmField(job, "url"), xrmField(job, "postingUrl"));
      const dedupeKey = parsed.dedupeKey || xrmField(job, "dedupeKey") || jobDedupeKey({ company, title, location, url });
      const query = [company, title].filter(Boolean).join(" ") || url || dedupeKey;
      const candidates = await this.searchXrmRecords({ objectType: "job", query, limit: 500 });
      const normalizedUrl = normalizeUrl(url);
      const normalizedTitle = normalizeName(title);
      const normalizedCompany = normalizeName(company);

      const matches = candidates
        .filter((candidate) => candidate.id !== parsed.jobId)
        .map((candidate) => {
          const candidateUrl = normalizeUrl(xrmField(candidate, "url") || xrmField(candidate, "postingUrl"));
          const candidateDedupeKey = xrmField(candidate, "dedupeKey") || jobDedupeKey({
            company: xrmField(candidate, "company"),
            title: xrmField(candidate, "title"),
            location: xrmField(candidate, "location"),
            url: candidateUrl
          });
          const exact =
            (normalizedUrl && candidateUrl === normalizedUrl) ||
            (dedupeKey && candidateDedupeKey === dedupeKey);
          const possible =
            !exact &&
            normalizedCompany &&
            normalizedTitle &&
            normalizeName(xrmField(candidate, "company")) === normalizedCompany &&
            normalizeName(xrmField(candidate, "title")) === normalizedTitle;
          return exact || possible
            ? {
                id: candidate.id,
                displayName: candidate.displayName,
                externalKey: candidate.externalKey,
                objectType: candidate.objectType?.slug,
                match: exact ? "exact" : "possible",
                fields: xrmFields(candidate)
              }
            : undefined;
        })
        .filter((candidate): candidate is NonNullable<typeof candidate> => Boolean(candidate));

      const exactMatches = matches.filter((candidate) => candidate.match === "exact");
      const possibleMatches = matches.filter((candidate) => candidate.match === "possible");
      return {
        input: { title, company, location, url, dedupeKey },
        duplicateStatus: exactMatches.length > 0 ? "duplicate" : possibleMatches.length > 0 ? "possible_duplicate" : "clear",
        exactMatches,
        possibleMatches: possibleMatches.slice(0, parsed.limit),
        recommendation:
          exactMatches.length > 0
            ? "Link to the existing job instead of creating another canonical job."
            : possibleMatches.length > 0
              ? "Review possible duplicates before promoting this signal."
              : "No duplicate found. It is safe to promote a canonical job record."
      };
    },

    async ingestJobSearchRawSignal(input: unknown) {
      const parsed = jobSearchRawSignalSchema.parse(input);
      const role = compactText(parsed.role ?? parsed.title);
      const company = compactText(parsed.company);
      const title = parsed.title || [role, company ? `at ${company}` : ""].filter(Boolean).join(" ") || "Raw job signal";
      const receivedAt = parsed.receivedAt ?? new Date().toISOString();
      const candidateJobKey = [company, role]
        .map((value) => slugPart(String(value ?? "")))
        .filter(Boolean)
        .join(":") || slugPart(title);
      const duplicateCheck = await this.checkJobSearchDuplicate({
        title: role,
        company,
        location: parsed.location,
        url: parsed.postingUrl,
        dedupeKey: candidateJobKey
      });
      const record = await this.upsertXrmRecord({
        objectType: "raw_job_signal",
        externalKey: parsed.externalKey ?? `job-search:signal:${slugPart(`${title}-${receivedAt}`)}`,
        displayName: title,
        fields: {
          title,
          sourceTitle: parsed.sourceTitle,
          sourceKind: parsed.sourceKind,
          sourceUrl: parsed.sourceUrl,
          receivedAt,
          status: duplicateCheck.duplicateStatus === "duplicate" ? "matched_existing" : parsed.status,
          company,
          role,
          location: parsed.location,
          postingUrl: parsed.postingUrl,
          rawText: parsed.rawText,
          extractionStatus: parsed.extractionStatus,
          dedupeStatus: duplicateCheck.duplicateStatus,
          candidateJobKey,
          agentNotes: parsed.agentNotes
        },
        status: "active",
        source: "job_search_source_inbox",
        metadata: { templateKey: "job_search", source: "job_search_source_inbox", ...(parsed.metadata ?? {}) }
      });
      return { record, duplicateCheck };
    },

    async promoteJobSearchSignalToJob(input: unknown) {
      const parsed = jobSearchPromoteSignalSchema.parse(input);
      const signal = await this.getXrmRecord(parsed.signalId);
      if (!signal || signal.objectType?.slug !== "raw_job_signal") {
        throw serviceError("raw_job_signal_not_found", 404, "raw_job_signal_not_found");
      }
      const signalFields = xrmFields(signal);
      const role = firstNonEmpty(parsed.fields["title"], parsed.fields["role"], signalFields["role"], signalFields["title"]) ?? signal.displayName;
      const company = firstNonEmpty(parsed.fields["company"], signalFields["company"]);
      const url = firstNonEmpty(parsed.fields["url"], parsed.fields["postingUrl"], signalFields["postingUrl"], signalFields["sourceUrl"]);
      const location = firstNonEmpty(parsed.fields["location"], signalFields["location"]);
      const duplicateCheck = await this.checkJobSearchDuplicate({ title: role, company, location, url });
      const existingJobId = parsed.jobId ?? duplicateCheck.exactMatches[0]?.id;

      if (existingJobId) {
        const existingJob = await this.getXrmRecord(existingJobId);
        await this.upsertXrmRecord({
          objectType: "raw_job_signal",
          recordId: signal.id,
          externalKey: signal.externalKey ?? undefined,
          displayName: signal.displayName,
          fields: {
            ...signalFields,
            status: "matched_existing",
            dedupeStatus: "duplicate",
            promotedJobId: existingJobId,
            agentNotes: firstNonEmpty(signalFields["agentNotes"], "Matched existing job during promotion.")
          },
          status: signal.status,
          source: signal.source ?? "job_search_source_inbox",
          metadata: signal.metadata ?? {}
        });
        await this.linkXrmRecords({
          relationshipType: "signal_matches_existing_job",
          sourceRecordId: signal.id,
          targetRecordId: existingJobId,
          source: "job_search_source_inbox",
          metadata: { duplicateCheck }
        }).catch(() => undefined);
        return { signal: await this.getXrmRecord(signal.id), job: existingJob, duplicateCheck, promoted: false };
      }

      if (!parsed.createJob) {
        return { signal, job: null, duplicateCheck, promoted: false };
      }

      const dedupeKey = jobDedupeKey({ company, title: role, location, url });
      const job = await this.upsertXrmRecord({
        objectType: "job",
        externalKey: `job-search:job:${slugPart(`${company ?? "unknown"}-${role}`)}`,
        displayName: company ? `${role} at ${company}` : role,
        fields: {
          title: role,
          company,
          platform: signalFields["sourceTitle"],
          location,
          status: parsed.status,
          fitRate: parsed.fields["fitRate"] ?? 0,
          currentFitRate: parsed.fields["currentFitRate"] ?? parsed.fields["fitRate"] ?? 0,
          pushableFitRate: parsed.fields["pushableFitRate"] ?? 0,
          decisionState: "New",
          applicationStage: "Not started",
          canonicalJobKey: slugPart(`${company ?? "unknown"}-${role}`),
          dedupeKey,
          duplicateStatus: "canonical",
          companyCanonicalName: company,
          normalizedTitle: normalizeName(role),
          discoveredAt: xrmField(signal, "receivedAt", new Date().toISOString()),
          nextActionAt: new Date().toISOString(),
          nextAction: "Calculate fit and decide whether to prepare an application packet.",
          url,
          sourceUrl: signalFields["sourceUrl"],
          source: signalFields["sourceTitle"],
          fullDescription: signalFields["rawText"],
          description: (compactText(String(signalFields["rawText"] ?? "")) ?? "").slice(0, 240),
          ...parsed.fields
        },
        status: "active",
        source: "job_search_source_inbox",
        metadata: { templateKey: "job_search", promotedFromSignalId: signal.id }
      });
      if (!job) {
        throw serviceError("job_create_failed", 500, "job_create_failed");
      }
      await this.upsertXrmRecord({
        objectType: "raw_job_signal",
        recordId: signal.id,
        externalKey: signal.externalKey ?? undefined,
        displayName: signal.displayName,
        fields: { ...signalFields, status: "promoted", dedupeStatus: "clear", promotedJobId: job.id },
        status: signal.status,
        source: signal.source ?? "job_search_source_inbox",
        metadata: signal.metadata ?? {}
      });
      await this.linkXrmRecords({
        relationshipType: "signal_promoted_to_job",
        sourceRecordId: signal.id,
        targetRecordId: job.id,
        source: "job_search_source_inbox",
        metadata: { duplicateCheck }
      }).catch(() => undefined);
      return { signal: await this.getXrmRecord(signal.id), job: await this.getXrmRecord(job.id), duplicateCheck, promoted: true };
    },

    async suggestJobSearchApplicationChannel(input: unknown) {
      const parsed = jobSearchChannelSchema.parse(input);
      const [job, application] = await Promise.all([
        parsed.jobId ? this.getXrmRecord(parsed.jobId) : Promise.resolve(undefined),
        parsed.applicationId ? this.getXrmRecord(parsed.applicationId) : Promise.resolve(undefined)
      ]);
      const source = firstNonEmpty(parsed.source, xrmField(job, "source"), xrmField(job, "platform"), xrmField(application, "source"));
      const platform = firstNonEmpty(parsed.platform, xrmField(job, "platform"), xrmField(application, "externalPlatform"));
      const directEmailAvailable =
        parsed.directEmailAvailable ?? Boolean(parsed.contactEmail || xrmField(application, "targetEmail") || xrmField(job, "contactEmail"));
      const platformApplyAvailable =
        parsed.platformApplyAvailable ??
        (["true", "yes", "1"].includes(xrmField(job, "platformApplyAvailable").toLowerCase()) ||
          Boolean(xrmField(job, "externalApplyUrl") || xrmField(job, "url")));
      const quickApplyAvailable = parsed.quickApplyAvailable ?? ["true", "yes", "1"].includes(xrmField(job, "quickApplyAvailable").toLowerCase());
      const hasWarmSource = [source, platform].join(" ").toLowerCase().includes("warm") || Boolean(xrmField(application, "responsiblePerson"));

      const suggestion = hasWarmSource && directEmailAvailable
        ? {
            channel: "warm_referral_first",
            reason: "A warm contact or responsible person exists. Draft context and wait for human approval before external messaging."
          }
        : platformApplyAvailable && directEmailAvailable
          ? {
              channel: "platform_then_recruiter_email",
              reason: "Use the canonical platform for submission, then use recruiter email only for approved follow-up."
            }
          : quickApplyAvailable
            ? {
                channel: "quick_apply_with_review",
                reason: "Quick apply exists, but the human should review CV, packet, and submission state first."
              }
            : platformApplyAvailable
              ? {
                  channel: "company_careers",
                  reason: "A platform/career URL is available and no warmer channel is known."
                }
              : {
                  channel: "manual_research",
                  reason: "No reliable application channel is known. Research contact or application URL before drafting."
                };

      return {
        ...suggestion,
        safetyClass: "human_external_action_required",
        inputs: { source, platform, directEmailAvailable, platformApplyAvailable, quickApplyAvailable, hasWarmSource }
      };
    },

    async prepareJobSearchApplicationPacket(input: unknown) {
      const parsed = jobSearchApplicationPacketSchema.parse(input);
      const [application, job, fit, cv, coverLetter, contact] = await Promise.all([
        parsed.applicationId ? this.getXrmRecord(parsed.applicationId) : Promise.resolve(undefined),
        parsed.jobId ? this.getXrmRecord(parsed.jobId) : Promise.resolve(undefined),
        parsed.fitId ? this.getXrmRecord(parsed.fitId) : Promise.resolve(undefined),
        parsed.cvVersionId ? this.getXrmRecord(parsed.cvVersionId) : Promise.resolve(undefined),
        parsed.coverLetterId ? this.getXrmRecord(parsed.coverLetterId) : Promise.resolve(undefined),
        parsed.targetContactId ? this.getXrmRecord(parsed.targetContactId) : Promise.resolve(undefined)
      ]);
      const role = firstNonEmpty(parsed.role, xrmField(application, "role"), xrmField(job, "title")) ?? "Application";
      const company = firstNonEmpty(parsed.company, xrmField(application, "company"), xrmField(job, "company")) ?? "Company";
      const channel =
        firstNonEmpty(parsed.channel, xrmField(application, "channel"), xrmField(job, "applicationChannelRecommendation")) ??
        (await this.suggestJobSearchApplicationChannel({ jobId: parsed.jobId, applicationId: parsed.applicationId })).channel;
      const title = parsed.title ?? `${company} ${role} packet`;
      const record = await this.upsertXrmRecord({
        objectType: "application_packet",
        externalKey: `job-search:packet:${slugPart(`${company}-${role}-${parsed.applicationId ?? parsed.jobId ?? Date.now()}`)}`,
        displayName: title,
        fields: {
          title,
          status: parsed.status,
          company,
          role,
          applicationId: application?.displayName,
          jobId: job?.displayName,
          fitId: fit?.displayName,
          cvVersionId: cv?.displayName,
          coverLetterId: coverLetter?.displayName,
          targetContactId: contact?.displayName,
          channel,
          approvalStatus: parsed.approvalStatus,
          createdAt: new Date().toISOString(),
          submittedAt: "",
          packetSummary:
            parsed.packetSummary ??
            `Draft-only packet for ${role} at ${company}. Human must review CV, cover letter, target channel, and submission before external use.`,
          humanReviewNotes: parsed.humanReviewNotes,
          fileRefs: parsed.fileRefs
        },
        status: "active",
        source: "job_search_packet",
        metadata: { templateKey: "job_search", source: "job_search_packet", ...(parsed.metadata ?? {}) }
      });
      if (!record) {
        throw serviceError("application_packet_create_failed", 500, "application_packet_create_failed");
      }

      const links = [
        parsed.applicationId ? ["packet_for_application", parsed.applicationId] : undefined,
        parsed.jobId ? ["packet_for_job", parsed.jobId] : undefined,
        parsed.fitId ? ["packet_created_from_fit", parsed.fitId] : undefined,
        parsed.cvVersionId ? ["packet_uses_cv", parsed.cvVersionId] : undefined,
        parsed.coverLetterId ? ["packet_uses_cover_letter", parsed.coverLetterId] : undefined,
        parsed.targetContactId ? ["packet_targets_contact", parsed.targetContactId] : undefined
      ].filter((link): link is [string, string] => Boolean(link));
      await Promise.all(
        links.map(([relationshipType, targetRecordId]) =>
          this.linkXrmRecords({
            relationshipType,
            sourceRecordId: record.id,
            targetRecordId,
            source: "job_search_packet",
            metadata: { source: "job_search_packet" }
          }).catch(() => undefined)
        )
      );

      if (application) {
        await this.upsertXrmRecord({
          objectType: application.objectType?.slug ?? "application",
          recordId: application.id,
          externalKey: application.externalKey ?? undefined,
          displayName: application.displayName,
          fields: {
            ...xrmFields(application),
            applicationPacketId: title,
            channel,
            nextAction: "Review application packet and approve, revise, or archive.",
            nextActionAt: new Date().toISOString()
          },
          status: application.status,
          source: application.source ?? "job_search_packet",
          metadata: application.metadata ?? {}
        });
      }

      return this.getXrmRecord(record.id);
    },

    async getJobSearchApplicationLedger(input: unknown) {
      const parsed = jobSearchApplicationLedgerSchema.parse(input);
      const application = await this.getXrmRecord(parsed.applicationId);
      if (!application || application.objectType?.slug !== "application") {
        throw serviceError("application_not_found", 404, "application_not_found");
      }
      const events = await this.listXrmRecordEvents({ recordId: parsed.applicationId, limit: parsed.limit });
      const relationships = await this.listXrmRelationships({ recordId: parsed.applicationId, limit: 100 });
      return {
        application,
        events,
        relationships,
        summary: {
          stage: xrmField(application, "stage"),
          responsiblePerson: xrmField(application, "responsiblePerson"),
          lastInboundAt: xrmField(application, "lastInboundAt"),
          lastOutboundAt: xrmField(application, "lastOutboundAt"),
          nextAction: xrmField(application, "nextAction"),
          nextActionAt: xrmField(application, "nextActionAt")
        }
      };
    },

    async recordJobSearchApplicationEvent(input: unknown) {
      const parsed = jobSearchApplicationEventSchema.parse(input);
      const application = await this.getXrmRecord(parsed.applicationId);
      if (!application || application.objectType?.slug !== "application") {
        throw serviceError("application_not_found", 404, "application_not_found");
      }
      const externalOutboundEvent =
        parsed.direction === "outbound" &&
        ["connection_request_sent", "connection_sent", "message_sent", "inmail_sent", "email_sent"].includes(parsed.type);
      if (externalOutboundEvent && (!parsed.humanConfirmed || !actionResultHasProof(parsed))) {
        throw serviceError(
          "external_application_event_requires_human_confirmation_and_proof",
          409,
          "external_application_event_requires_human_confirmation_and_proof"
        );
      }
      const occurredAt = parsed.occurredAt ?? new Date().toISOString();
      const event = await this.logActivity({
        xrmRecordId: parsed.applicationId,
        type: parsed.type,
        channel: parsed.channel,
        direction: parsed.direction,
        subject: parsed.subject,
        body: parsed.body,
        externalUrl: parsed.externalUrl,
        occurredAt,
        idempotencyKey: parsed.idempotencyKey,
        metadata: {
          templateKey: "job_search",
          source: "job_search_application_ledger",
          externalReference: parsed.externalReference,
          humanConfirmed: parsed.humanConfirmed,
          confirmationSource: parsed.confirmationSource,
          proof: parsed.proof,
          ...(parsed.metadata ?? {})
        }
      });
      const applicationFields = xrmFields(application);
      const lastField = parsed.direction === "inbound" ? "lastInboundAt" : parsed.direction === "outbound" ? "lastOutboundAt" : undefined;
      await this.upsertXrmRecord({
        objectType: "application",
        recordId: application.id,
        externalKey: application.externalKey ?? undefined,
        displayName: application.displayName,
        fields: {
          ...applicationFields,
          ...(lastField ? { [lastField]: occurredAt } : {}),
          lastTouchAt: occurredAt
        },
        status: application.status,
        source: application.source ?? "job_search_application_ledger",
        metadata: application.metadata ?? {}
      });
      return { event, application: await this.getXrmRecord(application.id) };
    },

    async getJobSearchActionQueue(input: unknown = {}) {
      const parsed = jobSearchActionQueueSchema.parse(input);
      const records = await this.searchXrmRecords({ objectType: "action_suggestion", query: "job_search", limit: Math.max(parsed.limit, 100) });
      const filtered = records.filter((record) => {
        if (xrmField(record, "templateKey") !== "job_search") return false;
        if (parsed.status && xrmField(record, "status") !== parsed.status) return false;
        return true;
      });
      return filtered.slice(0, parsed.limit);
    },

    async proposeJobSearchAction(input: unknown) {
      const parsed = jobSearchActionProposalSchema.parse(input);
      const target = await findXrmRecordByReference(db, parsed.targetObjectType, parsed.targetRecordId);
      const now = new Date().toISOString();
      const directExternalAction = actionKindDeclaresExternalEffect(parsed.actionKind);
      const externalSafety = actionSafetyDeclaresExternalEffect(parsed.safetyClass);
      const approvalRequired = parsed.approvalRequired || directExternalAction || externalSafety;
      const approvalDecision = approvalRequired ? "pending" : "not_required";
      const runId = parsed.runId ?? `job-search:run:${slugPart(`${parsed.actionKind}-${Date.now()}`)}`;
      const targetRecordId = target?.id ?? parsed.targetRecordId ?? "";
      const targetObjectType = parsed.targetObjectType ?? target?.objectType?.slug ?? "";
      const fields = {
        title: parsed.title,
        templateKey: "job_search",
        targetViewKey: parsed.targetViewKey ?? "",
        targetObjectType,
        targetRecordId,
        targetRecord: parsed.targetRecord ?? target?.displayName ?? "",
        actionKind: parsed.actionKind,
        safetyClass: parsed.safetyClass,
        status: approvalRequired ? "approval_required" : "proposed",
        priority: parsed.priority,
        confidence: parsed.confidence,
        recommendedAction: parsed.recommendedAction,
        reason: parsed.reason ?? "",
        evidence: parsed.evidence ?? "",
        draftOutput: parsed.draftOutput ?? "",
        approvalRequired: approvalRequired ? "Human approval required before external effect" : "Not required for local-only action",
        approvalReason:
          parsed.approvalReason ??
          (approvalRequired ? "The action can affect an external relationship or application state." : "Local-only action."),
        approvalDecision,
        approvalDecidedAt: "",
        approvalDecidedBy: "",
        approvalDecisionReason: "",
        createdByAgent: parsed.createdByAgent,
        runId,
        resultStatus: "",
        resultSummary: "",
        externalEffectDeclared: false,
        humanConfirmedExternalEffect: false,
        externalEffectProof: "",
        externalReference: "",
        auditRef: parsed.auditRef ?? "",
        dueAt: parsed.dueAt ?? now,
        receiptComplete: Boolean(targetRecordId && parsed.safetyClass && parsed.evidence && runId && approvalDecision)
      };
      const action = await this.upsertXrmRecord({
        objectType: "action_suggestion",
        externalKey: `job-search:suggestion:${slugPart(`${parsed.actionKind}-${parsed.title}`)}-${Date.now()}`,
        displayName: parsed.title,
        fields,
        status: approvalRequired ? "approval_required" : "active",
        source: "job_search_action_queue",
        metadata: { templateKey: "job_search", source: "job_search_action_queue", ...(parsed.metadata ?? {}) }
      });
      if (!action) {
        throw serviceError("action_suggestion_create_failed", 500, "action_suggestion_create_failed");
      }

      if (target?.id && target.objectType?.slug) {
        await this.linkXrmRecords({
          relationshipType: `suggestion_for_${target.objectType.slug}`,
          sourceRecordId: action.id,
          targetRecordId: target.id,
          source: "job_search_action_queue",
          metadata: { source: "job_search_action_queue" }
        }).catch(() => undefined);
      }

      let approval = null;
      if (approvalRequired) {
        approval = await this.upsertXrmRecord({
          objectType: "approval_request",
          externalKey: `job-search:approval:${action.id}`,
          displayName: `Approve ${parsed.title}`,
          fields: {
            title: `Approve ${parsed.title}`,
            templateKey: "job_search",
            status: "pending",
            requestedAction: parsed.recommendedAction,
            decision: "pending",
            owner: "Human operator",
            requestedAt: now,
            decidedAt: "",
            actionSuggestionId: action.id,
            targetRecordId,
            evidence: parsed.evidence ?? "",
            safetyClass: parsed.safetyClass
          },
          status: "pending",
          source: "job_search_action_queue",
          metadata: { templateKey: "job_search", source: "job_search_action_queue" }
        });
        if (approval) {
          await this.linkXrmRecords({
            relationshipType: "approval_for_suggestion",
            sourceRecordId: approval.id,
            targetRecordId: action.id,
            source: "job_search_action_queue",
            metadata: { source: "job_search_action_queue" }
          }).catch(() => undefined);
        }
      }

      return {
        action: await this.getXrmRecord(action.id),
        approval,
        receipt: actionReceiptFields(fields)
      };
    },

    async approveJobSearchAction(input: unknown) {
      const parsed = jobSearchActionDecisionSchema.parse(input);
      const action = await this.getXrmRecord(parsed.actionId);
      if (!action || action.objectType?.slug !== "action_suggestion") {
        throw serviceError("action_suggestion_not_found", 404, "action_suggestion_not_found");
      }
      if (actionIsRejected(action)) {
        throw serviceError("action_suggestion_already_rejected", 409, "action_suggestion_already_rejected");
      }

      const now = new Date().toISOString();
      const fields = {
        ...xrmFields(action),
        status: "approved",
        approvalDecision: "approved",
        approvalDecidedAt: now,
        approvalDecidedBy: parsed.decidedBy,
        approvalDecisionReason: parsed.decisionReason ?? "",
        receiptComplete: true
      };
      await this.upsertXrmRecord({
        objectType: "action_suggestion",
        recordId: action.id,
        externalKey: action.externalKey ?? undefined,
        displayName: action.displayName,
        fields,
        status: "approved",
        source: action.source ?? "job_search_action_queue",
        metadata: action.metadata ?? {}
      });

      const relatedApprovals = (action.targetRelationships ?? [])
        .filter((relationship) => relationship.relationshipType?.key === "approval_for_suggestion" && relationship.sourceRecord?.objectType?.slug === "approval_request")
        .map((relationship) => relationship.sourceRecord)
        .filter((record): record is NonNullable<typeof record> => Boolean(record));
      await Promise.all(
        relatedApprovals.map((approval) =>
          this.upsertXrmRecord({
            objectType: "approval_request",
            recordId: approval.id,
            externalKey: approval.externalKey ?? undefined,
            displayName: approval.displayName,
            fields: {
              ...xrmFields(approval),
              status: "approved",
              decision: parsed.decisionReason ?? "approved",
              decidedAt: now,
              decidedBy: parsed.decidedBy
            },
            status: "approved",
            source: approval.source ?? "job_search_action_queue",
            metadata: approval.metadata ?? {}
          })
        )
      );

      return {
        action: await this.getXrmRecord(action.id),
        approvalsUpdated: relatedApprovals.length
      };
    },

    async rejectJobSearchAction(input: unknown) {
      const parsed = jobSearchActionDecisionSchema.parse(input);
      const action = await this.getXrmRecord(parsed.actionId);
      if (!action || action.objectType?.slug !== "action_suggestion") {
        throw serviceError("action_suggestion_not_found", 404, "action_suggestion_not_found");
      }
      const now = new Date().toISOString();
      const fields = {
        ...xrmFields(action),
        status: "rejected",
        approvalDecision: "rejected",
        approvalDecidedAt: now,
        approvalDecidedBy: parsed.decidedBy,
        approvalDecisionReason: parsed.decisionReason ?? ""
      };
      await this.upsertXrmRecord({
        objectType: "action_suggestion",
        recordId: action.id,
        externalKey: action.externalKey ?? undefined,
        displayName: action.displayName,
        fields,
        status: "rejected",
        source: action.source ?? "job_search_action_queue",
        metadata: action.metadata ?? {}
      });

      const relatedApprovals = (action.targetRelationships ?? [])
        .filter((relationship) => relationship.relationshipType?.key === "approval_for_suggestion" && relationship.sourceRecord?.objectType?.slug === "approval_request")
        .map((relationship) => relationship.sourceRecord)
        .filter((record): record is NonNullable<typeof record> => Boolean(record));
      await Promise.all(
        relatedApprovals.map((approval) =>
          this.upsertXrmRecord({
            objectType: "approval_request",
            recordId: approval.id,
            externalKey: approval.externalKey ?? undefined,
            displayName: approval.displayName,
            fields: {
              ...xrmFields(approval),
              status: "rejected",
              decision: parsed.decisionReason ?? "rejected",
              decidedAt: now,
              decidedBy: parsed.decidedBy
            },
            status: "rejected",
            source: approval.source ?? "job_search_action_queue",
            metadata: approval.metadata ?? {}
          })
        )
      );

      return {
        action: await this.getXrmRecord(action.id),
        approvalsUpdated: relatedApprovals.length
      };
    },

    async runJobSearchLocalAction(input: unknown) {
      const parsed = jobSearchActionLocalRunSchema.parse(input);
      const action = await this.getXrmRecord(parsed.actionId);
      if (!action || action.objectType?.slug !== "action_suggestion") {
        throw serviceError("action_suggestion_not_found", 404, "action_suggestion_not_found");
      }
      if (actionIsRejected(action)) {
        throw serviceError("rejected_action_cannot_run", 409, "rejected_action_cannot_run");
      }
      const fields = xrmFields(action);
      const actionKind = xrmField(action, "actionKind");
      const localSafe =
        !actionKindDeclaresExternalEffect(actionKind) || /^(draft|prepare|review|calculate|rank|wait|summarize|create_task|update_record)/.test(actionKind.toLowerCase());
      if (!localSafe) {
        throw serviceError("external_action_cannot_run_as_local_action", 409, "external_action_cannot_run_as_local_action");
      }

      const now = new Date().toISOString();
      const run = await this.upsertXrmRecord({
        objectType: "action_run",
        externalKey: `job-search:run:local:${action.id}:${Date.now()}`,
        displayName: `Local run - ${action.displayName}`,
        fields: {
          title: `Local run - ${action.displayName}`,
          templateKey: "job_search",
          status: "completed",
          mode: parsed.mode,
          blueprint: actionKind,
          startedAt: now,
          finishedAt: now,
          inputSummary: `Local ${parsed.mode} run for action suggestion ${action.displayName}.`,
          outputSummary: parsed.outputSummary ?? "Local run completed. No external action was taken.",
          inputSnapshot: {
            actionId: action.id,
            receipt: actionReceiptFields(fields)
          },
          outputSnapshot: parsed.outputSnapshot,
          error: "",
          externalEffectDeclared: false,
          humanConfirmedExternalEffect: false,
          externalEffectProof: "",
          auditRef: parsed.auditRef ?? xrmField(action, "auditRef")
        },
        status: "completed",
        source: "job_search_action_queue",
        metadata: { templateKey: "job_search", source: "job_search_action_queue", operator: parsed.operator }
      });
      if (!run) {
        throw serviceError("action_run_create_failed", 500, "action_run_create_failed");
      }

      await this.linkXrmRecords({
        relationshipType: "run_for_suggestion",
        sourceRecordId: run.id,
        targetRecordId: action.id,
        source: "job_search_action_queue",
        metadata: { source: "job_search_action_queue" }
      }).catch(() => undefined);

      await this.upsertXrmRecord({
        objectType: "action_suggestion",
        recordId: action.id,
        externalKey: action.externalKey ?? undefined,
        displayName: action.displayName,
        fields: {
          ...fields,
          status: "local_run_completed",
          resultStatus: "local_completed",
          resultSummary: parsed.outputSummary ?? "Local run completed. No external action was taken.",
          lastRunId: run.id,
          lastRunAt: now,
          externalEffectDeclared: false
        },
        status: "active",
        source: action.source ?? "job_search_action_queue",
        metadata: action.metadata ?? {}
      });

      return {
        run: await this.getXrmRecord(run.id),
        action: await this.getXrmRecord(action.id)
      };
    },

    async recordJobSearchActionResult(input: unknown) {
      const parsed = jobSearchActionResultSchema.parse(input);
      const action = await this.getXrmRecord(parsed.actionId);
      if (!action || action.objectType?.slug !== "action_suggestion") {
        throw serviceError("action_suggestion_not_found", 404, "action_suggestion_not_found");
      }
      if (actionIsRejected(action)) {
        throw serviceError("rejected_action_cannot_record_result", 409, "rejected_action_cannot_record_result");
      }
      const externalEffectDeclared = actionResultDeclaresExternalEffect(parsed);
      if (externalEffectDeclared && !actionIsApproved(action)) {
        throw serviceError("external_action_result_requires_approval", 409, "external_action_result_requires_approval");
      }
      if (externalEffectDeclared && (!parsed.humanConfirmed || !actionResultHasProof(parsed))) {
        throw serviceError("external_action_result_requires_human_confirmation_and_proof", 409, "external_action_result_requires_human_confirmation_and_proof");
      }

      const fields = xrmFields(action);
      const now = new Date().toISOString();
      const run = await this.upsertXrmRecord({
        objectType: "action_run",
        externalKey: `job-search:run:result:${action.id}:${Date.now()}`,
        displayName: `Result - ${action.displayName}`,
        fields: {
          title: `Result - ${action.displayName}`,
          templateKey: "job_search",
          status: parsed.status,
          mode: externalEffectDeclared ? "external_result_recorded" : "local_result_recorded",
          blueprint: xrmField(action, "actionKind"),
          startedAt: now,
          finishedAt: now,
          inputSummary: `Recorded ${parsed.resultType} for action suggestion ${action.displayName}.`,
          outputSummary: parsed.outputSummary ?? "",
          inputSnapshot: {
            actionId: action.id,
            receipt: actionReceiptFields(fields)
          },
          outputSnapshot: parsed.outputSnapshot,
          error: parsed.error ?? "",
          externalEffectDeclared,
          humanConfirmedExternalEffect: parsed.humanConfirmed,
          externalEffectProof: parsed.proof ?? "",
          externalReference: parsed.externalReference ?? "",
          externalUrl: parsed.externalUrl ?? "",
          auditRef: parsed.auditRef ?? xrmField(action, "auditRef")
        },
        status: parsed.status,
        source: "job_search_action_queue",
        metadata: { templateKey: "job_search", source: "job_search_action_queue", recordedBy: parsed.recordedBy }
      });
      if (!run) {
        throw serviceError("action_run_create_failed", 500, "action_run_create_failed");
      }

      await this.linkXrmRecords({
        relationshipType: "run_for_suggestion",
        sourceRecordId: run.id,
        targetRecordId: action.id,
        source: "job_search_action_queue",
        metadata: { source: "job_search_action_queue" }
      }).catch(() => undefined);

      await this.upsertXrmRecord({
        objectType: "action_suggestion",
        recordId: action.id,
        externalKey: action.externalKey ?? undefined,
        displayName: action.displayName,
        fields: {
          ...fields,
          status: externalEffectDeclared ? "external_result_recorded" : parsed.status,
          resultStatus: parsed.status,
          resultType: parsed.resultType,
          resultSummary: parsed.outputSummary ?? "",
          resultError: parsed.error ?? "",
          lastRunId: run.id,
          lastRunAt: now,
          externalEffectDeclared,
          humanConfirmedExternalEffect: parsed.humanConfirmed,
          externalEffectProof: parsed.proof ?? "",
          externalReference: parsed.externalReference ?? "",
          externalUrl: parsed.externalUrl ?? ""
        },
        status: externalEffectDeclared ? "external_result_recorded" : parsed.status,
        source: action.source ?? "job_search_action_queue",
        metadata: action.metadata ?? {}
      });

      const target = await findXrmRecordByReference(db, xrmField(action, "targetObjectType"), xrmField(action, "targetRecordId"));
      if (externalEffectDeclared && target?.objectType?.slug === "application") {
        await this.recordJobSearchApplicationEvent({
          applicationId: target.id,
          type: parsed.resultType === "external_send" || parsed.resultType === "external_message" ? "email_sent" : "manual_note",
          channel: "manual",
          direction: "outbound",
          subject: `Confirmed external action: ${action.displayName}`,
          body: parsed.outputSummary,
          externalUrl: parsed.externalUrl,
          externalReference: parsed.externalReference,
          humanConfirmed: parsed.humanConfirmed,
          confirmationSource: parsed.recordedBy,
          proof: parsed.proof,
          occurredAt: now,
          idempotencyKey: `job-search:action-result:${run.id}`,
          metadata: { actionId: action.id, actionRunId: run.id, resultType: parsed.resultType }
        });
      }

      return {
        run: await this.getXrmRecord(run.id),
        action: await this.getXrmRecord(action.id)
      };
    },

    async syncJobSearchSetupTodos(
      items: Array<JobSearchSetupTodo | (JobSearchSetupWarning & { owner?: SetupOwner; status?: "open"; title?: string; why?: string; agentInstruction?: string })>
    ) {
      const activeKeys = new Set(items.map((item) => `job-search:setup:todo:${item.key}`));
      await Promise.all(
        items.map((item) => {
          const title = "title" in item && item.title ? item.title : "message" in item ? item.message : item.key;
          const why = "why" in item && item.why ? item.why : "message" in item ? item.message : "";
          const owner = "owner" in item && item.owner ? item.owner : "human";
          const agentInstruction =
            "agentInstruction" in item && item.agentInstruction
              ? item.agentInstruction
              : "Address or acknowledge this setup warning before running the related agent action.";
          return this.upsertXrmRecord({
            objectType: "setup_todo",
            externalKey: `job-search:setup:todo:${item.key}`,
            displayName: title,
            fields: {
              key: item.key,
              templateKey: "job_search",
              category: item.category,
              severity: item.severity,
              owner,
              status: "open",
              title,
              why,
              suggestedAction: item.suggestedAction,
              agentInstruction
            },
            status: "open",
            source: "job-search-setup",
            metadata: { templateKey: "job_search", source: "job-search-setup" }
          });
        })
      );

      const existing = await this.searchXrmRecords({ objectType: "setup_todo", limit: 500 });
      await Promise.all(
        existing
          .filter((record) => record.externalKey?.startsWith("job-search:setup:todo:") && !activeKeys.has(record.externalKey))
          .map((record) =>
            db
              .update(xrmRecords)
              .set({
                status: "done",
                fields: { ...jsonObject(record.fields), status: "done" },
                updatedAt: new Date()
              })
              .where(eq(xrmRecords.id, record.id))
          )
      );
    },

    async configureJobSearchSetup(input: unknown = {}) {
      const inputObject = input && typeof input === "object" && !Array.isArray(input) ? (input as Record<string, unknown>) : {};
      const sourcesProvided = Object.prototype.hasOwnProperty.call(inputObject, "sources");
      const parsedInput = jobSearchSetupSchema.parse(input);
      const parsed = parsedInput;
      const playbookBody = buildJobSearchSetupPlaybook(parsed);
      const agentPrompt = buildJobSearchAgentPrompt(parsed);
      const metadata = {
        templateKey: "job_search",
        source: "job-search-setup",
        generatedAt: new Date().toISOString()
      };
      const profileFields = buildJobSearchProfileFields(parsed);
      const activeSourceKeys = new Set(parsed.sources.map((source) => `job-search:setup:source:${slugPart(source.title)}`));
      const existingSetupSources = await this.searchXrmRecords({ objectType: "source_config", limit: 500 });
      const existingSetupBlueprints = await this.searchXrmRecords({ objectType: "action_blueprint", limit: 500 });
      const isJobSearchSourceConfig = (record: { externalKey?: string | null; source?: string | null; metadata?: unknown }) =>
        record.externalKey?.startsWith("job-search:setup:source:") ||
        record.externalKey?.startsWith("job-search:source:") ||
        record.source === "job-search-setup" ||
        jsonObject(record.metadata)["templateKey"] === "job_search";

      const profileRecord = await this.upsertXrmRecord({
        objectType: "job_search_profile",
        externalKey: "job-search:setup:profile:active",
        displayName: profileFields.title,
        fields: profileFields,
        status: "active",
        source: "job-search-setup",
        metadata
      });

      if (sourcesProvided) {
        await Promise.all(
          existingSetupSources
            .filter((record) => isJobSearchSourceConfig(record) && !activeSourceKeys.has(record.externalKey ?? ""))
            .map((record) =>
              db
                .update(xrmRecords)
                .set({
                  status: "archived",
                  fields: { ...xrmFields(record), status: "archived" },
                  deletedAt: new Date(),
                  updatedAt: new Date()
                })
                .where(eq(xrmRecords.id, record.id))
            )
        );
      }

      if (sourcesProvided) {
        await Promise.all(
          parsed.sources.map((source) =>
            this.upsertXrmRecord({
              objectType: "source_config",
              externalKey: `job-search:setup:source:${slugPart(source.title)}`,
              displayName: source.title,
              fields: {
                title: source.title,
                channel: source.channel,
                sourceUrl: source.sourceUrl,
                cadence: source.cadence,
                status: "configured",
                importInstructions: source.importInstructions,
                privacyNotes: source.privacyNotes
              },
              status: "active",
              source: "job-search-setup",
              metadata
            })
          )
        );
      }

      const blueprintRecords = buildJobSearchActionBlueprints(parsed, existingSetupBlueprints);

      await Promise.all(
        blueprintRecords.map((blueprint) =>
          this.upsertXrmRecord({
            objectType: "action_blueprint",
            externalKey: `job-search:setup:blueprint:${blueprint.key}`,
            displayName: blueprint.title,
            fields: blueprint.fields,
            status: "active",
            source: "job-search-setup",
            metadata
          })
        )
      );

      await Promise.all([
        this.upsertXrmRecord({
          objectType: "automation_timer",
          externalKey: "job-search:setup:timer:import-fit",
          displayName: "Daily source import and fit scoring",
          fields: {
            title: "Daily source import and fit scoring",
            cadence: parsed.schedule.importCadence,
            timerKind: "source_import_and_fit",
            timezone: parsed.schedule.timezone,
            nextRunAt: null,
            lastRunAt: null,
            lastRunSummary: "Not run yet. This is an operating instruction until a scheduler/agent executes it.",
            runner: "manual_or_agent",
            task: "Import configured sources, dedupe postings, preserve raw descriptions, and calculate job fit.",
            blueprint: "Import job postings from configured sources; Calculate job fit with evidence",
            approvalRequired: "No approval to score; approval required before applying or sending.",
            status: "planned_manual"
          },
          status: "active",
          source: "job-search-setup",
          metadata
        }),
        this.upsertXrmRecord({
          objectType: "automation_timer",
          externalKey: "job-search:setup:timer:review-drafts",
          displayName: "Daily review, drafts, and follow-ups",
          fields: {
            title: "Daily review, drafts, and follow-ups",
            cadence: parsed.schedule.reviewCadence,
            timerKind: "drafts_and_followups",
            timezone: parsed.schedule.timezone,
            nextRunAt: null,
            lastRunAt: null,
            lastRunSummary: "Not run yet. This is an operating instruction until a scheduler/agent executes it.",
            runner: "manual_or_agent",
            task: "Review high-fit suggestions, prepare CV edit suggestions and cover letter drafts, draft follow-ups, and create approval tasks.",
            blueprint: "Prepare CV for an application packet; Draft cover letters for high-fit applications; Draft recruiter and application follow-ups",
            approvalRequired: parsed.automationPolicy.approvalRequired ? "Always required" : "Configured as optional",
            status: "planned_manual"
          },
          status: "active",
          source: "job-search-setup",
          metadata
        })
      ]);

      const playbookRecord = await this.upsertXrmRecord({
        objectType: "operator_playbook",
        externalKey: "job-search:playbook:generated",
        displayName: "Configured job search operating playbook",
        fields: {
          title: "Configured job search operating playbook",
          audience: "Human operator and local LLM agent running job applications in oXRM.",
          startCommand: "./oxrm start && ./oxrm ready && ./oxrm cli setup:job-search:get",
          setupChecklist:
            "1. Confirm job sources.\n2. Confirm CV template and editing policy.\n3. Confirm cover letter policy.\n4. Confirm fit rubric and threshold.\n5. Confirm daily timers.\n6. Confirm notification and approval policy.",
          dailyLoop:
            "Morning: import sources and score new postings.\nAfternoon: review high-fit suggestions and prepare drafts.\nEvening: record external applications, recruiter messages, and follow-ups.",
          agentInstructions: agentPrompt,
          humanInstructions: "Approve final documents and external actions. Record what was actually sent or submitted after doing it outside oXRM.",
          playbookBody,
          notificationPolicy: JSON.stringify(parsed.notificationPolicy),
          notes: parsed.notes,
          status: "active"
        },
        status: "active",
        source: "job-search-setup",
        metadata
      });

      if (profileRecord?.id && playbookRecord?.id) {
        await this.linkXrmRecords({
          relationshipType: "setup_uses_profile",
          sourceRecordId: playbookRecord.id,
          targetRecordId: profileRecord.id,
          source: "job-search-setup",
          metadata
        }).catch(() => undefined);
      }

      const setup = await this.getJobSearchSetup();
      await this.syncJobSearchSetupTodos(setup.todos);
      return this.getJobSearchSetup();
    },

    async deleteXrmRecord(id: string) {
      const [deleted] = await db
        .update(xrmRecords)
        .set({ status: "archived", deletedAt: new Date(), updatedAt: new Date() })
        .where(eq(xrmRecords.id, id))
        .returning({ id: xrmRecords.id });
      return { deleted: deleted !== undefined, recordId: id };
    },

    async createXrmRelationshipType(input: unknown) {
      const parsed = createXrmRelationshipTypeSchema.parse(input);
      const [sourceObjectType, targetObjectType] = await Promise.all([
        parsed.sourceObjectType ? this.getXrmObjectType(parsed.sourceObjectType) : Promise.resolve(undefined),
        parsed.targetObjectType ? this.getXrmObjectType(parsed.targetObjectType) : Promise.resolve(undefined)
      ]);

      const [relationshipType] = await db
        .insert(xrmRelationshipTypes)
        .values({
          key: parsed.key,
          label: parsed.label,
          inverseLabel: parsed.inverseLabel,
          sourceObjectTypeId: sourceObjectType?.id,
          targetObjectTypeId: targetObjectType?.id,
          cardinality: parsed.cardinality,
          metadataSchema: parsed.metadataSchema ?? {},
          system: parsed.system,
          active: parsed.active
        })
        .onConflictDoUpdate({
          target: xrmRelationshipTypes.key,
          set: {
            label: parsed.label,
            inverseLabel: parsed.inverseLabel,
            sourceObjectTypeId: sourceObjectType?.id,
            targetObjectTypeId: targetObjectType?.id,
            cardinality: parsed.cardinality,
            metadataSchema: parsed.metadataSchema ?? {},
            system: parsed.system,
            active: parsed.active,
            updatedAt: new Date()
          }
        })
        .returning();
      return relationshipType;
    },

    async linkXrmRecords(input: unknown) {
      const parsed = linkXrmRecordsSchema.parse(input);
      const relationshipType = await db.query.xrmRelationshipTypes.findFirst({
        where: eq(xrmRelationshipTypes.key, parsed.relationshipType)
      });
      if (!relationshipType) {
        throw new Error(`xrm_relationship_type_not_found:${parsed.relationshipType}`);
      }

      const [relationship] = await db
        .insert(xrmRecordRelationships)
        .values({
          relationshipTypeId: relationshipType.id,
          sourceRecordId: parsed.sourceRecordId,
          targetRecordId: parsed.targetRecordId,
          metadata: parsed.metadata ?? {},
          source: parsed.source,
          createdByAgentId: parsed.createdByAgentId
        })
        .onConflictDoUpdate({
          target: [
            xrmRecordRelationships.relationshipTypeId,
            xrmRecordRelationships.sourceRecordId,
            xrmRecordRelationships.targetRecordId
          ],
          set: {
            metadata: parsed.metadata ?? {},
            source: parsed.source,
            deletedAt: null,
            updatedAt: new Date()
          }
        })
        .returning();
      return relationship;
    },

    async listXrmRelationships(input: unknown = {}) {
      const parsed = listXrmRelationshipsSchema.parse(input);
      const relationshipType = parsed.relationshipType
        ? await db.query.xrmRelationshipTypes.findFirst({ where: eq(xrmRelationshipTypes.key, parsed.relationshipType) })
        : undefined;
      if (parsed.relationshipType && !relationshipType) {
        return [];
      }
      const recordCondition =
        parsed.recordId && parsed.direction === "source"
          ? eq(xrmRecordRelationships.sourceRecordId, parsed.recordId)
          : parsed.recordId && parsed.direction === "target"
            ? eq(xrmRecordRelationships.targetRecordId, parsed.recordId)
            : parsed.recordId
              ? or(eq(xrmRecordRelationships.sourceRecordId, parsed.recordId), eq(xrmRecordRelationships.targetRecordId, parsed.recordId))
              : undefined;
      const conditions = [
        relationshipType ? eq(xrmRecordRelationships.relationshipTypeId, relationshipType.id) : undefined,
        recordCondition,
        parsed.includeDeleted ? undefined : isNull(xrmRecordRelationships.deletedAt)
      ].filter((condition): condition is NonNullable<typeof condition> => condition !== undefined);

      return db.query.xrmRecordRelationships.findMany({
        where: conditions.length > 0 ? and(...conditions) : undefined,
        with: {
          relationshipType: true,
          sourceRecord: { with: { objectType: true } },
          targetRecord: { with: { objectType: true } }
        },
        orderBy: [desc(xrmRecordRelationships.updatedAt)],
        limit: parsed.limit
      });
    },

    async listXrmRecordEvents(input: { recordId: string; limit?: number | undefined }) {
      return db.query.activities.findMany({
        where: eq(activities.xrmRecordId, input.recordId),
        with: { lead: true, person: true, company: true, task: true, assignment: true, xrmRecord: true },
        orderBy: [desc(activities.occurredAt)],
        limit: input.limit ?? 100
      });
    },

    async getLinkedApplicationForJob(jobId: string) {
      const relationshipType = await db.query.xrmRelationshipTypes.findFirst({
        where: eq(xrmRelationshipTypes.key, "application_targets_job")
      });
      const relationship = relationshipType
        ? await db.query.xrmRecordRelationships.findFirst({
            where: and(
              eq(xrmRecordRelationships.relationshipTypeId, relationshipType.id),
              eq(xrmRecordRelationships.targetRecordId, jobId),
              isNull(xrmRecordRelationships.deletedAt)
            ),
            with: {
              sourceRecord: true
            },
            orderBy: [desc(xrmRecordRelationships.updatedAt)]
          })
        : undefined;
      if (relationship?.sourceRecord?.id) {
        return this.getXrmRecord(relationship.sourceRecord.id);
      }

      const job = await this.getXrmRecord(jobId);
      const applicationId = xrmField(job, "applicationId", "");
      if (!applicationId) {
        return null;
      }
      return this.getXrmRecord(applicationId);
    },

    async getJobWorkflowState(jobId: string) {
      const job = await this.getXrmRecord(jobId);
      if (!job || job.objectType?.slug !== "job") {
        throw serviceError("job_not_found", 404, "job_not_found");
      }
      const linkedApplication = await this.getLinkedApplicationForJob(jobId);
      return {
        job,
        linkedApplication,
        workflow: allowedJobActions(job, linkedApplication)
      };
    },

    async runJobWorkflowAction(jobId: string, input: unknown) {
      const parsed = runJobWorkflowActionSchema.parse(input);
      const current = await this.getJobWorkflowState(jobId);
      if (!isJobWorkflowActionAllowed(current.workflow, parsed.action)) {
        throw serviceError("job_action_not_allowed", 409, "job_action_not_allowed");
      }

      const now = new Date().toISOString();
      const jobFields = xrmFields(current.job);
      const title = xrmField(current.job, "title", current.job.displayName);
      const company = xrmField(current.job, "company", "Company");
      const jobObjectType = current.job.objectType?.slug ?? "job";

      const updateJob = async (fields: Record<string, unknown>) =>
        this.upsertXrmRecord({
          objectType: jobObjectType,
          recordId: current.job.id,
          displayName: current.job.displayName,
          externalKey: current.job.externalKey ?? undefined,
          fields: { ...jobFields, ...fields, viewedAt: jobFields["viewedAt"] || now },
          status: current.job.status,
          source: current.job.source ?? "job_workflow",
          metadata: current.job.metadata ?? {}
        });

      const updateApplication = async (fields: Record<string, unknown>) => {
        if (!current.linkedApplication) {
          throw serviceError("linked_application_not_found", 409, "linked_application_not_found");
        }
        const appFields = xrmFields(current.linkedApplication);
        return this.upsertXrmRecord({
          objectType: current.linkedApplication.objectType?.slug ?? "application",
          recordId: current.linkedApplication.id,
          displayName: current.linkedApplication.displayName,
          externalKey: current.linkedApplication.externalKey ?? undefined,
          fields: { ...appFields, ...fields, lastTouchAt: now },
          status: current.linkedApplication.status,
          source: current.linkedApplication.source ?? "job_workflow",
          metadata: current.linkedApplication.metadata ?? {}
        });
      };

      switch (parsed.action) {
        case "start_application": {
          if (current.linkedApplication) {
            throw serviceError("duplicate_active_application", 409, "duplicate_active_application");
          }
          const createdApplication = await this.upsertXrmRecord({
            objectType: "application",
            externalKey: `job-application:${jobId}`,
            displayName: `${title} at ${company}`,
            fields: {
              role: title,
              company,
              stage: "Preparing",
              fitRate: jobFields["fitRate"],
              responsiblePerson: jobFields["responsiblePerson"] ?? jobFields["contact"],
              jobId,
              jobUrl: jobFields["url"],
              source: "job_workflow",
              appliedAt: "",
              lastTouchAt: now,
              nextActionAt: now,
              nextAction: "Choose CV, tailor the cover letter, and review before applying.",
              cvVersion: jobFields["recommendedCv"] ?? "",
              coverLetterVersion: ""
            },
            source: "job_workflow",
            metadata: { templateKey: "job_search", source: "job_workflow" }
          });
          if (!createdApplication) {
            throw serviceError("application_create_failed", 500, "application_create_failed");
          }
          await this.linkXrmRecords({
            relationshipType: "application_targets_job",
            sourceRecordId: createdApplication.id,
            targetRecordId: jobId,
            source: "job_workflow",
            metadata: { action: parsed.action }
          });
          await updateJob({
            applicationId: createdApplication.id,
            applicationStage: "Preparing",
            decisionState: "Reviewing",
            lastTouchAt: now,
            nextActionAt: now,
            nextAction: "Continue application draft: choose CV and cover letter."
          });
          break;
        }
        case "save_for_later":
          await updateJob({ decisionState: "Saved", applicationStage: "Not started", lastTouchAt: now });
          break;
        case "remove_from_saved":
        case "reconsider":
          await updateJob({ decisionState: "Reviewing", applicationStage: "Not started", lastTouchAt: now });
          break;
        case "mark_not_fit":
          await updateJob({
            decisionState: "Not a fit",
            applicationStage: "Not started",
            notFitReason: parsed.reason ?? "Marked not a fit",
            lastTouchAt: now,
            nextActionAt: "",
            nextAction: ""
          });
          break;
        case "cancel_draft":
          await updateApplication({ stage: "Closed", closingReason: "Withdrawn", nextActionAt: "", nextAction: "Draft canceled." });
          await updateJob({ applicationStage: "Closed", closingReason: "Withdrawn", decisionState: "Reviewing", lastTouchAt: now });
          break;
        case "withdraw":
          await updateApplication({ stage: "Closed", closingReason: "Withdrawn", nextActionAt: "", nextAction: "Application withdrawn." });
          await updateJob({ applicationStage: "Closed", closingReason: "Withdrawn", decisionState: "Reviewing", lastTouchAt: now });
          break;
        case "archive":
          await updateJob({ decisionState: "Archived", lastTouchAt: now });
          break;
        case "reopen":
          if (current.linkedApplication) {
            await updateApplication({ stage: "Preparing", closingReason: "", nextAction: "Reopened. Review the application packet.", nextActionAt: now });
            await updateJob({ applicationStage: "Preparing", closingReason: "", decisionState: "Reviewing", nextActionAt: now });
          } else {
            await updateJob({ decisionState: "Reviewing", applicationStage: "Not started", closingReason: "", lastTouchAt: now });
          }
          break;
        case "open_application":
        case "continue_application":
        case "view_application":
          await updateJob({ lastTouchAt: now });
          break;
      }

      return this.getJobWorkflowState(jobId);
    },

    async listXrmSemanticFields(input: { limit?: number | undefined } = {}) {
      return db.query.xrmSemanticFields.findMany({
        with: { mappings: { with: { objectType: true, fieldDefinition: true } } },
        orderBy: [asc(xrmSemanticFields.key)],
        limit: input.limit ?? 100
      });
    },

    async upsertXrmSemanticField(input: unknown) {
      const parsed = upsertXrmSemanticFieldSchema.parse(input);
      const [field] = await db
        .insert(xrmSemanticFields)
        .values({
          key: parsed.key,
          label: parsed.label,
          dataType: parsed.dataType,
          description: parsed.description,
          metadata: parsed.metadata ?? {}
        })
        .onConflictDoUpdate({
          target: xrmSemanticFields.key,
          set: {
            label: parsed.label,
            dataType: parsed.dataType,
            description: parsed.description,
            metadata: parsed.metadata ?? {},
            updatedAt: new Date()
          }
        })
        .returning();
      return field;
    },

    async upsertXrmFieldMapping(input: unknown) {
      const parsed = upsertXrmFieldMappingSchema.parse(input);
      return db.transaction(async (tx) => {
        const objectType = await tx.query.xrmObjectTypes.findFirst({ where: eq(xrmObjectTypes.slug, parsed.objectType) });
        if (!objectType) {
          throw new Error(`xrm_object_type_not_found:${parsed.objectType}`);
        }
        const semanticField = await tx.query.xrmSemanticFields.findFirst({ where: eq(xrmSemanticFields.key, parsed.semanticFieldKey) });
        if (!semanticField) {
          throw new Error(`xrm_semantic_field_not_found:${parsed.semanticFieldKey}`);
        }
        const fieldDefinition = await tx.query.xrmFieldDefinitions.findFirst({
          where: and(eq(xrmFieldDefinitions.objectTypeId, objectType.id), eq(xrmFieldDefinitions.key, parsed.fieldKey))
        });

        const [mapping] = await tx
          .insert(xrmFieldMappings)
          .values({
            objectTypeId: objectType.id,
            fieldDefinitionId: fieldDefinition?.id,
            fieldKey: parsed.fieldKey,
            semanticFieldId: semanticField.id,
            confidence: parsed.confidence,
            transform: parsed.transform ?? {},
            metadata: parsed.metadata ?? {}
          })
          .onConflictDoUpdate({
            target: [xrmFieldMappings.objectTypeId, xrmFieldMappings.fieldKey, xrmFieldMappings.semanticFieldId],
            set: {
              fieldDefinitionId: fieldDefinition?.id,
              confidence: parsed.confidence,
              transform: parsed.transform ?? {},
              metadata: parsed.metadata ?? {},
              updatedAt: new Date()
            }
          })
          .returning();
        return mapping;
      });
    },

    async listXrmRecordFiles(input: { recordId: string; limit?: number | undefined }) {
      return db.query.xrmFiles.findMany({
        where: eq(xrmFiles.recordId, input.recordId),
        orderBy: [asc(xrmFiles.kind), asc(xrmFiles.title)],
        limit: input.limit ?? 100
      });
    },

    async createXrmFile(input: unknown) {
      const parsed = createXrmFileSchema.parse(input);
      const [file] = await db
        .insert(xrmFiles)
        .values({
          recordId: parsed.recordId,
          kind: parsed.kind,
          title: parsed.title,
          path: parsed.path,
          mimeType: parsed.mimeType,
          size: parsed.size,
          checksum: parsed.checksum,
          metadata: parsed.metadata ?? {},
          createdByAgentId: parsed.createdByAgentId
        })
        .onConflictDoUpdate({
          target: [xrmFiles.recordId, xrmFiles.path],
          set: {
            kind: parsed.kind,
            title: parsed.title,
            mimeType: parsed.mimeType,
            size: parsed.size,
            checksum: parsed.checksum,
            metadata: parsed.metadata ?? {},
            updatedAt: new Date()
          }
        })
        .returning();
      return file;
    },

    async getWorkspaceLayout(input: unknown = {}) {
      const parsed = workspaceLayoutSchema.parse(input);
      const [objectTypes, views] = await Promise.all([
        this.listXrmObjectTypes({ templateKey: parsed.templateKey, active: true, limit: 100 }),
        this.listViews({ templateKey: parsed.templateKey, limit: 100 })
      ]);

      const visibleViews = views.filter((view) => view.audience !== "hidden" && view.placement !== "hidden");
      const viewResults = await Promise.all(
        visibleViews.map(async (view) => ({
          placement: view.placement,
          displayOrder: view.displayOrder,
          result: await this.runView({ key: view.key, limit: parsed.limit })
        }))
      );
      const sortedViewResults = [...viewResults].sort((a, b) => a.displayOrder - b.displayOrder);

      const summarySource = sortedViewResults.some((entry) => entry.placement === "summary")
        ? sortedViewResults.filter((entry) => entry.placement === "summary")
        : sortedViewResults.filter((entry) => entry.placement === "main" || entry.placement === "secondary").slice(0, 6);
      const summary = summarySource
        .map((entry) => ({
          key: entry.result.view.key,
          label: entry.result.view.name,
          objectType: entry.result.view.objectType,
          value: entry.result.total
        }));

      return {
        mode: parsed.templateKey === "outreach" ? "outreach" : "job_search",
        label: labelFromKey(parsed.templateKey),
        templateKey: parsed.templateKey === "outreach" ? "outreach" : "job_search",
        template: {
          key: parsed.templateKey,
          label: labelFromKey(parsed.templateKey)
        },
        objectTypes,
        summary,
        views: {
          main: sortedViewResults.filter((entry) => entry.placement === "main").map((entry) => entry.result),
          secondary: sortedViewResults.filter((entry) => entry.placement === "secondary").map((entry) => entry.result),
          sidebar: sortedViewResults.filter((entry) => entry.placement === "sidebar").map((entry) => entry.result),
          summary: sortedViewResults.filter((entry) => entry.placement === "summary").map((entry) => entry.result)
        }
      };
    },

    async listLeads(input: { query?: string | undefined; limit?: number | undefined } = {}) {
      const limit = input.limit ?? 100;
      const where = input.query
        ? or(
            ilike(leads.fullName, `%${input.query}%`),
            ilike(leads.company, `%${input.query}%`),
            ilike(leads.title, `%${input.query}%`),
            ilike(leads.linkedinUrl, `%${input.query}%`),
            ilike(leads.salesnavUrl, `%${input.query}%`),
            ilike(leads.email, `%${input.query}%`)
          )
        : undefined;

      return db.query.leads.findMany({
        where,
        with: {
          person: true,
          companyEntity: true,
          leadRecord: true
        },
        orderBy: [desc(leads.updatedAt)],
        limit
      });
    },

    async getLead(id: string) {
      return db.query.leads.findFirst({
        where: eq(leads.id, id),
        with: {
          person: {
            with: {
              emailAddresses: true,
              company: true
            }
          },
          companyEntity: {
            with: {
              domains: true
            }
          },
          leadRecord: true,
          assignments: true,
          activities: true,
          bookings: true,
          tasks: true
        }
      });
    },

    async createLead(input: unknown) {
      const parsed = createLeadSchema.parse(input);
      const { lead } = await db.transaction((tx) => upsertLeadRecord(tx, parsed));
      return lead;
    },

    async updateLead(id: string, input: unknown) {
      const parsed = updateLeadSchema.parse(input);
      const [updated] = await db
        .update(leads)
        .set({
          fullName: parsed.fullName,
          company: parsed.company,
          companyId: undefined,
          title: parsed.title,
          linkedinUrl: normalizeUrl(parsed.linkedinUrl),
          salesnavUrl: normalizeUrl(parsed.salesnavUrl),
          email: normalizeEmail(parsed.email),
          phone: parsed.phone,
          location: parsed.location,
          source: parsed.source,
          ownerAgentId: parsed.ownerAgentId,
          notes: parsed.notes,
          customFields: parsed.customFields,
          updatedAt: new Date()
        })
        .where(eq(leads.id, id))
        .returning();
      return updated;
    },

    async listCompanies(input: { query?: string | undefined; limit?: number | undefined } = {}) {
      const where = input.query
        ? or(
            ilike(companies.name, `%${input.query}%`),
            ilike(companies.normalizedName, `%${input.query}%`),
            ilike(companies.primaryDomain, `%${input.query}%`)
          )
        : undefined;
      return db.query.companies.findMany({
        where,
        with: { domains: true },
        orderBy: [desc(companies.updatedAt)],
        limit: input.limit ?? 100
      });
    },

    async listPeople(input: { query?: string | undefined; limit?: number | undefined } = {}) {
      const where = input.query
        ? or(
            ilike(people.fullName, `%${input.query}%`),
            ilike(people.normalizedFullName, `%${input.query}%`),
            ilike(people.title, `%${input.query}%`)
          )
        : undefined;
      return db.query.people.findMany({
        where,
        with: { emailAddresses: true, company: true },
        orderBy: [desc(people.updatedAt)],
        limit: input.limit ?? 100
      });
    },

    async deleteLead(id: string) {
      const deleted = await db.delete(leads).where(eq(leads.id, id)).returning({ id: leads.id });
      return {
        deleted: deleted.length > 0,
        leadId: id
      };
    },

    async listFlows() {
      return db.query.flows.findMany({
        with: {
          steps: true
        },
        orderBy: [desc(flows.updatedAt)]
      });
    },

    async getSyntheticDataSummary() {
      const syntheticLeadWhere = or(
        eq(leads.source, "cli-smoke"),
        eq(leads.source, "db-smoke"),
        ilike(leads.source, "stress-test-%")
      );
      const syntheticFlowWhere = ilike(flows.name, "Stress Test %");
      const syntheticLeadIds = (await db.select({ id: leads.id }).from(leads).where(syntheticLeadWhere)).map(
        (lead) => lead.id
      );
      const syntheticLeadIdWhere =
        syntheticLeadIds.length > 0 ? inArray(activities.leadId, syntheticLeadIds) : undefined;
      const syntheticAssignmentLeadWhere =
        syntheticLeadIds.length > 0 ? inArray(assignments.leadId, syntheticLeadIds) : undefined;

      return {
        leads: syntheticLeadIds.length,
        assignments: syntheticAssignmentLeadWhere ? await db.$count(assignments, syntheticAssignmentLeadWhere) : 0,
        activities: syntheticLeadIdWhere ? await db.$count(activities, syntheticLeadIdWhere) : 0,
        stressFlows: await db.$count(flows, syntheticFlowWhere)
      };
    },

    async cleanupSyntheticData() {
      const syntheticLeadWhere = or(
        eq(leads.source, "cli-smoke"),
        eq(leads.source, "db-smoke"),
        ilike(leads.source, "stress-test-%")
      );
      const syntheticFlowWhere = ilike(flows.name, "Stress Test %");

      return db.transaction(async (tx) => {
        const deletedLeads = await tx.delete(leads).where(syntheticLeadWhere).returning({ id: leads.id });
        const deletedFlows = await tx.delete(flows).where(syntheticFlowWhere).returning({ id: flows.id });

        return {
          deletedLeads: deletedLeads.length,
          deletedStressFlows: deletedFlows.length
        };
      });
    },

    async createFlow(input: unknown) {
      const parsed = z.object({
        name: z.string().min(1),
        description: z.string().optional(),
        steps: z
          .array(
            z.object({
              name: z.string().min(1),
              channel: z.enum(["linkedin", "salesnav", "email", "scheduler", "manual"]).default("manual"),
              defaultDelayDays: z.number().int().optional(),
              template: z.string().optional()
            })
          )
          .default([])
      }).parse(input);

      return db.transaction(async (tx) => {
        const [flow] = await tx
          .insert(flows)
          .values({ name: parsed.name, description: parsed.description })
          .returning();

        if (!flow) {
          throw new Error("Failed to create flow");
        }

        if (parsed.steps.length > 0) {
          await tx.insert(flowSteps).values(
            parsed.steps.map((step, index) => ({
              flowId: flow.id,
              stepOrder: index + 1,
              name: step.name,
              channel: step.channel,
              defaultDelayDays: step.defaultDelayDays,
              template: step.template
            }))
          );
        }

        return flow;
      });
    },

    async listAssignments(input: { status?: string | undefined; limit?: number | undefined } = {}) {
      const status = input.status as typeof assignments.$inferSelect.status | undefined;
      return db.query.assignments.findMany({
        where: status ? eq(assignments.status, status) : undefined,
        orderBy: [desc(assignments.updatedAt)],
        limit: input.limit ?? 100
      });
    },

    async createAssignment(input: unknown) {
      const parsed = createAssignmentSchema.parse(input);
      const [created] = await db
        .insert(assignments)
        .values({
          leadId: parsed.leadId,
          flowId: parsed.flowId,
          currentStepId: parsed.currentStepId,
          status: parsed.status,
          priority: parsed.priority,
          ownerAgentId: parsed.ownerAgentId,
          lastContactedAt: parsed.lastContactedAt ? new Date(parsed.lastContactedAt) : undefined,
          nextActionAt: parsed.nextActionAt ? new Date(parsed.nextActionAt) : undefined
        })
        .returning();
      if (created?.nextActionAt) {
        await db
          .insert(tasks)
          .values({
            title: `Follow up on lead ${created.leadId}`,
            type: "follow_up",
            status: "open",
            priority: created.priority,
            dueAt: created.nextActionAt,
            ownerAgentId: created.ownerAgentId,
            leadId: created.leadId,
            assignmentId: created.id,
            idempotencyKey: `assignment:${created.id}:next-action`
          })
          .onConflictDoUpdate({
            target: tasks.idempotencyKey,
            set: {
              priority: created.priority,
              dueAt: created.nextActionAt,
              ownerAgentId: created.ownerAgentId,
              updatedAt: new Date()
            }
          });
      }
      return created;
    },

    async recordOutreachEvent(input: unknown) {
      const parsed = recordOutreachEventSchema.parse(input);
      const assignmentInput = parsed.assignment ?? {};
      const activityInput = parsed.activity ?? {};
      const activityType = activityInput.type ?? "connection_sent";
      const activityChannel = activityInput.channel ?? "linkedin";
      const activityDirection = activityInput.direction ?? "outbound";
      const assignmentStatus = assignmentInput.status ?? "connection_sent";
      const assignmentPriority = assignmentInput.priority ?? 0;
      const occurredAt = activityInput.occurredAt ? new Date(activityInput.occurredAt) : new Date();
      const profileKey =
        normalizeUrl(parsed.lead.linkedinUrl) ??
        normalizeUrl(parsed.lead.salesnavUrl) ??
        normalizeEmail(parsed.lead.email) ??
        normalizeName(parsed.lead.fullName) ??
        parsed.lead.fullName;
      const externalId =
        parsed.externalKey ?? activityInput.externalId ?? `${activityChannel}:${activityType}:${profileKey}:${occurredAt.toISOString()}`;

      return db.transaction(async (tx) => {
        const existingActivity = await tx.query.activities.findFirst({
          where: or(eq(activities.idempotencyKey, externalId), eq(activities.externalId, externalId))
        });

        if (existingActivity) {
          const [lead, assignment] = await Promise.all([
            existingActivity.leadId
              ? tx.query.leads.findFirst({ where: eq(leads.id, existingActivity.leadId) })
              : Promise.resolve(null),
            existingActivity.assignmentId
              ? tx.query.assignments.findFirst({ where: eq(assignments.id, existingActivity.assignmentId) })
              : Promise.resolve(null)
          ]);
          const task = existingActivity.taskId
            ? await tx.query.tasks.findFirst({ where: eq(tasks.id, existingActivity.taskId) })
            : undefined;

          return {
            idempotent: true,
            lead,
            assignment,
            task,
            activity: existingActivity
          };
        }

        const { lead, person, company } = await upsertLeadRecord(tx, parsed.lead);

        const flowId =
          assignmentInput.flowId ??
          (await tx.query.flows.findFirst({ where: eq(flows.active, true), orderBy: [desc(flows.updatedAt)] }))?.id;

        if (!flowId) {
          throw new Error("No active flow found for outreach event");
        }

        let assignment = await tx.query.assignments.findFirst({
          where: and(eq(assignments.leadId, lead.id), eq(assignments.flowId, flowId))
        });
        const lastContactedAt = assignmentInput.lastContactedAt ? new Date(assignmentInput.lastContactedAt) : occurredAt;

        if (assignment) {
          [assignment] = await tx
            .update(assignments)
            .set({
              currentStepId: assignmentInput.currentStepId,
              status: assignmentStatus,
              priority: assignmentPriority,
              ownerAgentId: assignmentInput.ownerAgentId,
              lastContactedAt,
              nextActionAt: assignmentInput.nextActionAt ? new Date(assignmentInput.nextActionAt) : undefined,
              updatedAt: new Date()
            })
            .where(eq(assignments.id, assignment.id))
            .returning();
        } else {
          [assignment] = await tx
            .insert(assignments)
            .values({
              leadId: lead.id,
              flowId,
              currentStepId: assignmentInput.currentStepId,
              status: assignmentStatus,
              priority: assignmentPriority,
              ownerAgentId: assignmentInput.ownerAgentId,
              lastContactedAt,
              nextActionAt: assignmentInput.nextActionAt ? new Date(assignmentInput.nextActionAt) : undefined
            })
            .returning();
        }

        if (!assignment) {
          throw new Error("Failed to create or update outreach assignment");
        }

        const task = await upsertOutreachNextActionTask(tx, {
          config: parsed.nextActionTask,
          activityType,
          lead,
          personId: person.id,
          companyId: company?.id,
          assignmentId: assignment.id,
          ownerAgentId: assignmentInput.ownerAgentId,
          priority: assignmentPriority,
          occurredAt,
          assignmentNextActionAt: assignment.nextActionAt,
          profileKey
        });
        const metadata = mergeOutreachMetadata(activityInput);

        const [activity] = await tx
          .insert(activities)
          .values({
            leadId: lead.id,
            assignmentId: assignment.id,
            personId: person.id,
            companyId: company?.id,
            taskId: task?.id,
            type: activityType,
            channel: activityChannel,
            direction: activityDirection,
            subject: activityInput.subject,
            body: activityInput.body,
            providerThreadId: activityInput.providerThreadId,
            providerMessageId: activityInput.providerMessageId,
            externalId,
            externalUrl: activityInput.externalUrl,
            idempotencyKey: activityInput.idempotencyKey ?? externalId,
            metadata,
            occurredAt
          })
          .returning();

        if (!activity) {
          throw new Error("Failed to create outreach activity");
        }

        return {
          idempotent: false,
          lead,
          person,
          company,
          assignment,
          task,
          activity
        };
      });
    },

    async claimOutreachRecipients(input: unknown = {}) {
      const parsed = outreachClaimSchema.parse(input);
      const now = new Date();
      const claimedAt = now.toISOString();
      const runId = parsed.runId ?? `claim:${parsed.operator}:${now.getTime()}`;
      const weekStart = new Date(now);
      const day = weekStart.getUTCDay();
      const daysSinceMonday = (day + 6) % 7;
      weekStart.setUTCDate(weekStart.getUTCDate() - daysSinceMonday);
      weekStart.setUTCHours(0, 0, 0, 0);
      const dayStart = new Date(now);
      dayStart.setUTCHours(0, 0, 0, 0);
      const contactedStatuses = [
        "invited_connect_note",
        "sent_inmail",
        "sent_inmail_manual",
        "connected",
        "replied",
        "already_pending_connect"
      ];
      const statusList = sql.join(parsed.statuses.map((status) => sql`${status}`), sql`, `);
      const contactedStatusList = sql.join(contactedStatuses.map((status) => sql`${status}`), sql`, `);
      const campaignCondition = parsed.campaign ? sql`and xr.fields->>'campaign' = ${parsed.campaign}` : sql``;

      const countResult = await db.execute(sql`
        select
          count(*) filter (where xr.fields->>'sentAt' >= ${weekStart.toISOString()})::int as "weeklySent",
          count(*) filter (where xr.fields->>'sentAt' >= ${dayStart.toISOString()})::int as "dailySent"
        from xrm_records xr
        join xrm_object_types ot on ot.id = xr.object_type_id
        where ot.slug = 'lead'
          and xr.deleted_at is null
          and xr.fields->>'outreachChannel' = ${parsed.channel}
          and xr.fields->>'outreachStatus' in (${contactedStatusList})
          and xr.fields ? 'sentAt'
      `);
      const sentCounts = queryRows<{ weeklySent?: number | string | null; dailySent?: number | string | null }>(countResult)[0] ?? {};
      const weeklySent = Number(sentCounts.weeklySent ?? 0);
      const dailySent = Number(sentCounts.dailySent ?? 0);
      const weeklyRemaining = Math.max(0, parsed.weeklyCap - weeklySent);
      const dailyRemaining = parsed.dailyCap === undefined ? parsed.limit : Math.max(0, parsed.dailyCap - dailySent);
      const claimLimit = Math.min(parsed.limit, weeklyRemaining, dailyRemaining);

      if (claimLimit <= 0) {
        return {
          runId,
          claimedAt,
          campaign: parsed.campaign ?? null,
          channel: parsed.channel,
          requested: parsed.limit,
          claimed: 0,
          recipients: [],
          caps: {
            weeklyCap: parsed.weeklyCap,
            weeklySent,
            weeklyRemaining,
            dailyCap: parsed.dailyCap ?? null,
            dailySent,
            dailyRemaining: parsed.dailyCap === undefined ? null : dailyRemaining
          }
        };
      }

      const claimResult = await db.transaction(async (tx) => {
        return tx.execute(sql`
          with candidate as (
            select xr.*
            from xrm_records xr
            join xrm_object_types ot on ot.id = xr.object_type_id
            where ot.slug = 'lead'
              and xr.deleted_at is null
              and xr.status = 'active'
              and xr.fields->>'outreachChannel' = ${parsed.channel}
              and xr.fields->>'outreachStatus' in (${statusList})
              and coalesce(xr.fields->>'hubspotContactId', '') <> ''
              and coalesce(xr.fields->>'plannedMessage', '') <> ''
              and coalesce(xr.fields->>'linkedinUrl', xr.fields->>'salesnavUrl', '') <> ''
              ${campaignCondition}
            order by xr.updated_at asc, xr.created_at asc
            limit ${claimLimit}
            for update skip locked
          ),
          updated as (
            update xrm_records xr
            set
              fields = candidate.fields || jsonb_build_object(
                'outreachStatus', 'claimed',
                'claimedAt', ${claimedAt}::text,
                'claimedBy', ${parsed.operator}::text,
                'claimRunId', ${runId}::text,
                'approvedAction', ${parsed.channel}::text
              ),
              metadata = candidate.metadata || jsonb_build_object(
                'lastClaim', jsonb_build_object(
                  'claimedAt', ${claimedAt}::text,
                  'claimedBy', ${parsed.operator}::text,
                  'claimRunId', ${runId}::text,
                  'channel', ${parsed.channel}::text
                )
              ),
              source = coalesce(candidate.source, 'oxrm_claim'),
              updated_at = now()
            from candidate
            where xr.id = candidate.id
            returning
              xr.id,
              xr.external_key as "externalKey",
              xr.display_name as "displayName",
              xr.fields,
              xr.source,
              xr.updated_at as "updatedAt"
          )
          select * from updated
          order by "updatedAt" asc
        `);
      });
      const records = queryRows<{
        id: string;
        externalKey: string | null;
        displayName: string;
        fields: Record<string, unknown>;
        source: string | null;
        updatedAt: Date | string;
      }>(claimResult);

      return {
        runId,
        claimedAt,
        campaign: parsed.campaign ?? null,
        channel: parsed.channel,
        requested: parsed.limit,
        claimed: records.length,
        recipients: records.map((record) => {
          const fields = jsonObject(record.fields);
          return {
            xrmRecordId: record.id,
            externalKey: record.externalKey,
            displayName: record.displayName,
            hubspotContactId: String(fields["hubspotContactId"] ?? ""),
            campaign: String(fields["campaign"] ?? ""),
            sourceList: String(fields["sourceList"] ?? ""),
            channel: parsed.channel,
            action: parsed.channel,
            linkedinUrl: String(fields["linkedinUrl"] ?? ""),
            salesnavUrl: String(fields["salesnavUrl"] ?? ""),
            message: String(fields["plannedMessage"] ?? ""),
            claimedAt,
            claimedBy: parsed.operator,
            claimRunId: runId,
            fields
          };
        }),
        caps: {
          weeklyCap: parsed.weeklyCap,
          weeklySent,
          weeklyRemaining: Math.max(0, weeklyRemaining - records.length),
          dailyCap: parsed.dailyCap ?? null,
          dailySent,
          dailyRemaining: parsed.dailyCap === undefined ? null : Math.max(0, dailyRemaining - records.length)
        }
      };
    },

    async backfillLegacyOutreachEvents(input: unknown = {}) {
      const parsed = backfillLegacyOutreachEventsSchema.parse(input);
      const conditions = [
        parsed.activityId ? eq(activities.id, parsed.activityId) : undefined,
        parsed.leadId ? eq(activities.leadId, parsed.leadId) : undefined,
        parsed.channel ? eq(activities.channel, parsed.channel) : undefined,
        or(eq(activities.type, "connection_sent"), eq(activities.type, "connection_request_sent"))
      ].filter((condition): condition is NonNullable<typeof condition> => condition !== undefined);

      const candidates = await db.query.activities.findMany({
        where: and(...conditions),
        with: { lead: true, person: true, company: true, assignment: true, task: true },
        orderBy: [desc(activities.occurredAt)],
        limit: parsed.limit
      });

      const changes: Array<{
        activityId: string;
        before: {
          subject: string | null;
          body: string | null;
          metadata: unknown;
          taskId: string | null;
        };
        after: {
          subject: string;
          body: string | null;
          metadata: Record<string, unknown>;
          taskId?: string | null;
        };
      }> = [];

      for (const candidate of candidates) {
        const parsedBody = parseLegacyOutreachBody(candidate.body, candidate.externalUrl);
        if (!parsedBody) {
          continue;
        }

        const existingMetadata = isRecord(candidate.metadata) ? candidate.metadata : {};
        if (existingMetadata.noteStatus && existingMetadata.originalBody) {
          continue;
        }

        const parsedMetadata = Object.fromEntries(
          Object.entries(parsedBody).filter(([, value]) => value !== undefined && value !== "")
        );
        const metadata = {
          ...existingMetadata,
          ...parsedMetadata,
          normalizedBy: "legacy-outreach-backfill"
        };
        const subject = candidate.subject ?? `Connection request sent: ${candidate.lead?.fullName ?? "unknown lead"}`;
        const body =
          parsedBody.noteStatus === "confirmed_sent" && !parsed.overwriteConfirmedBody
            ? candidate.body
            : parsedBody.noteStatus === "confirmed_sent"
              ? parsedBody.originalBody
              : null;

        changes.push({
          activityId: candidate.id,
          before: {
            subject: candidate.subject,
            body: candidate.body,
            metadata: candidate.metadata,
            taskId: candidate.taskId
          },
          after: {
            subject,
            body,
            metadata,
            taskId: candidate.taskId
          }
        });
      }

      if (parsed.dryRun) {
        return {
          dryRun: true,
          matched: candidates.length,
          changed: changes.length,
          samples: changes.slice(0, 5)
        };
      }

      const applied = await db.transaction(async (tx) => {
        const appliedChanges = [];
        for (const change of changes) {
          const candidate = candidates.find((item) => item.id === change.activityId);
          if (!candidate) {
            continue;
          }

          let linkedTaskId = candidate.taskId;
          if (parsed.createTasks && !linkedTaskId && candidate.lead) {
            const existingMetadata = isRecord(change.after.metadata) ? change.after.metadata : {};
            const profileKey =
              normalizeUrl(String(existingMetadata.profileUrl ?? "")) ??
              normalizeUrl(candidate.lead.linkedinUrl ?? undefined) ??
              normalizeUrl(candidate.lead.salesnavUrl ?? undefined) ??
              normalizeEmail(candidate.lead.email ?? undefined) ??
              normalizeName(candidate.lead.fullName) ??
              candidate.lead.id;
            const task = await upsertOutreachNextActionTask(tx, {
              config: undefined,
              activityType: candidate.type,
              lead: candidate.lead,
              personId: candidate.personId,
              companyId: candidate.companyId,
              assignmentId: candidate.assignmentId,
              ownerAgentId: candidate.assignment?.ownerAgentId,
              priority: candidate.assignment?.priority ?? 0,
              occurredAt: candidate.occurredAt,
              assignmentNextActionAt: candidate.assignment?.nextActionAt,
              profileKey
            });
            linkedTaskId = task?.id ?? linkedTaskId;
          }

          await tx
            .update(activities)
            .set({
              subject: change.after.subject,
              body: change.after.body,
              metadata: change.after.metadata,
              taskId: linkedTaskId ?? undefined
            })
            .where(eq(activities.id, change.activityId));

          appliedChanges.push({
            ...change,
            after: {
              ...change.after,
              taskId: linkedTaskId
            }
          });
        }
        return appliedChanges;
      });

      return {
        dryRun: false,
        matched: candidates.length,
        changed: applied.length,
        samples: applied.slice(0, 5)
      };
    },

    async updateAssignment(id: string, input: unknown) {
      const parsed = updateAssignmentSchema.parse(input);
      const lastContactedAt =
        parsed.lastContactedAt === undefined || parsed.lastContactedAt === null
          ? parsed.lastContactedAt
          : new Date(parsed.lastContactedAt);
      const nextActionAt =
        parsed.nextActionAt === undefined || parsed.nextActionAt === null
          ? parsed.nextActionAt
          : new Date(parsed.nextActionAt);
      const [updated] = await db
        .update(assignments)
        .set({
          currentStepId: parsed.currentStepId,
          status: parsed.status,
          priority: parsed.priority,
          ownerAgentId: parsed.ownerAgentId,
          lastContactedAt,
          nextActionAt,
          updatedAt: new Date()
        })
        .where(eq(assignments.id, id))
        .returning();
      return updated;
    },

    async getDailyQueue(input: { limit?: number | undefined } = {}) {
      return db.query.tasks.findMany({
        where: and(inArray(tasks.status, ["open", "in_progress"]), lte(tasks.dueAt, new Date())),
        with: { lead: true, person: true, company: true, assignment: true, xrmRecord: true },
        orderBy: [desc(tasks.priority), desc(tasks.dueAt)],
        limit: input.limit ?? 25
      });
    },

    async getAssignmentQueue(input: { limit?: number | undefined } = {}) {
      return db.query.assignments.findMany({
        where: lte(assignments.nextActionAt, new Date()),
        orderBy: [desc(assignments.priority), desc(assignments.nextActionAt)],
        limit: input.limit ?? 25
      });
    },

    async getOverdueQueue(input: { limit?: number | undefined } = {}) {
      return db.query.tasks.findMany({
        where: and(inArray(tasks.status, ["open", "in_progress"]), lte(tasks.dueAt, new Date(Date.now() - 24 * 60 * 60 * 1000))),
        with: { lead: true, person: true, company: true, assignment: true, xrmRecord: true },
        orderBy: [desc(tasks.priority), desc(tasks.dueAt)],
        limit: input.limit ?? 25
      });
    },

    async listTasks(input: { status?: string | undefined; query?: string | undefined; limit?: number | undefined } = {}) {
      const status = input.status as typeof tasks.$inferSelect.status | undefined;
      const query = input.query
        ? or(
            ilike(tasks.title, `%${input.query}%`),
            ilike(tasks.description, `%${input.query}%`),
            ilike(tasks.idempotencyKey, `%${input.query}%`)
          )
        : undefined;
      const where = [status ? eq(tasks.status, status) : undefined, query].filter(
        (condition): condition is NonNullable<typeof condition> => condition !== undefined
      );
      return db.query.tasks.findMany({
        where: where.length > 0 ? and(...where) : undefined,
        with: { lead: true, person: true, company: true, assignment: true, xrmRecord: true },
        orderBy: [desc(tasks.priority), desc(tasks.dueAt)],
        limit: input.limit ?? 100
      });
    },

    async getTask(id: string) {
      return db.query.tasks.findFirst({
        where: eq(tasks.id, id),
        with: { lead: true, person: true, company: true, assignment: true, xrmRecord: true, events: true }
      });
    },

    async listLeadTasks(leadId: string, limit = 100) {
      return db.query.tasks.findMany({
        where: eq(tasks.leadId, leadId),
        with: { lead: true, person: true, company: true, assignment: true, xrmRecord: true, events: true },
        orderBy: [desc(tasks.priority), desc(tasks.dueAt)],
        limit
      });
    },

    async createTask(input: unknown) {
      const parsed = createTaskSchema.parse(input);
      return db.transaction(async (tx) => {
        let existing =
          parsed.idempotencyKey !== undefined
            ? await tx.query.tasks.findFirst({ where: eq(tasks.idempotencyKey, parsed.idempotencyKey) })
            : undefined;

        if (!existing) {
          [existing] = await tx
            .insert(tasks)
            .values({
              title: parsed.title,
              description: parsed.description,
              type: parsed.type,
              status: parsed.status,
              priority: parsed.priority,
              dueAt: parsed.dueAt ? new Date(parsed.dueAt) : undefined,
              ownerAgentId: parsed.ownerAgentId,
              personId: parsed.personId,
              companyId: parsed.companyId,
              leadId: parsed.leadId,
              assignmentId: parsed.assignmentId,
              xrmRecordId: parsed.xrmRecordId,
              idempotencyKey: parsed.idempotencyKey,
              metadata: parsed.metadata ?? {}
            })
            .returning();

          if (existing) {
            await tx.insert(taskEvents).values({
              taskId: existing.id,
              type: "created",
              metadata: { source: "service" }
            });
          }
        }

        return existing;
      });
    },

    async updateTask(id: string, input: unknown) {
      const parsed = updateTaskSchema.parse(input);
      const [updated] = await db
        .update(tasks)
        .set({
          title: parsed.title,
          description: parsed.description,
          type: parsed.type,
          status: parsed.status,
          priority: parsed.priority,
          dueAt: parsed.dueAt === undefined || parsed.dueAt === null ? parsed.dueAt : new Date(parsed.dueAt),
          ownerAgentId: parsed.ownerAgentId,
          personId: parsed.personId,
          companyId: parsed.companyId,
          leadId: parsed.leadId,
          assignmentId: parsed.assignmentId,
          xrmRecordId: parsed.xrmRecordId,
          idempotencyKey: parsed.idempotencyKey,
          metadata: parsed.metadata,
          updatedAt: new Date()
        })
        .where(eq(tasks.id, id))
        .returning();

      if (updated) {
        await db.insert(taskEvents).values({
          taskId: updated.id,
          type: parsed.status === "done" ? "completed" : "updated",
          metadata: { patch: parsed }
        });
      }

      return updated;
    },

    async completeTask(id: string, input: { completedAt?: string | undefined } = {}) {
      return this.updateTask(id, {
        status: "done",
        dueAt: null,
        metadata: {
          completedAt: input.completedAt ?? new Date().toISOString()
        }
      });
    },

    async postponeTask(id: string, input: { dueAt: string }) {
      return this.updateTask(id, {
        status: "open",
        dueAt: input.dueAt
      });
    },

    async cancelTask(id: string, input: { reason?: string | undefined } = {}) {
      return this.updateTask(id, {
        status: "canceled",
        metadata: input.reason ? { cancelReason: input.reason } : undefined
      });
    },

    async listActivities(
      input: {
        leadId?: string | undefined;
        personId?: string | undefined;
        companyId?: string | undefined;
        taskId?: string | undefined;
        xrmRecordId?: string | undefined;
        channel?: string | undefined;
        query?: string | undefined;
        limit?: number | undefined;
      } = {}
    ) {
      const query = input.query
        ? or(
            ilike(activities.subject, `%${input.query}%`),
            ilike(activities.body, `%${input.query}%`),
            ilike(activities.providerThreadId, `%${input.query}%`),
            ilike(activities.providerMessageId, `%${input.query}%`),
            ilike(activities.externalId, `%${input.query}%`),
            ilike(activities.externalUrl, `%${input.query}%`)
          )
        : undefined;
      const conditions = [
        input.leadId ? eq(activities.leadId, input.leadId) : undefined,
        input.personId ? eq(activities.personId, input.personId) : undefined,
        input.companyId ? eq(activities.companyId, input.companyId) : undefined,
        input.taskId ? eq(activities.taskId, input.taskId) : undefined,
        input.xrmRecordId ? eq(activities.xrmRecordId, input.xrmRecordId) : undefined,
        input.channel ? eq(activities.channel, input.channel as typeof activities.$inferSelect.channel) : undefined,
        query
      ].filter((condition): condition is NonNullable<typeof condition> => condition !== undefined);

      return db.query.activities.findMany({
        where: conditions.length > 0 ? and(...conditions) : undefined,
        with: { lead: true, person: true, company: true, task: true, assignment: true, xrmRecord: true },
        orderBy: [desc(activities.occurredAt)],
        limit: input.limit ?? 100
      });
    },

    async getActivity(id: string) {
      return db.query.activities.findFirst({
        where: eq(activities.id, id),
        with: { lead: true, person: true, company: true, task: true, assignment: true, xrmRecord: true }
      });
    },

    async searchMessages(
      input: {
        query?: string | undefined;
        leadId?: string | undefined;
        personId?: string | undefined;
        companyId?: string | undefined;
        taskId?: string | undefined;
        xrmRecordId?: string | undefined;
        channel?: string | undefined;
        direction?: string | undefined;
        threadId?: string | undefined;
        threadType?: "one_to_one" | "group" | undefined;
        run?: string | undefined;
        since?: string | undefined;
        until?: string | undefined;
        limit?: number | undefined;
      } = {}
    ) {
      const textQuery = compactText(input.query);
      const since = parseOptionalDate(input.since, "since");
      const until = parseOptionalDate(input.until, "until");
      const query = textQuery
        ? or(
            ilike(activities.subject, `%${textQuery}%`),
            ilike(activities.body, `%${textQuery}%`),
            ilike(activities.providerThreadId, `%${textQuery}%`),
            ilike(activities.providerMessageId, `%${textQuery}%`),
            ilike(activities.externalId, `%${textQuery}%`),
            ilike(activities.externalUrl, `%${textQuery}%`)
          )
        : undefined;
      const conditions = [
        inArray(activities.type, messageActivityTypes),
        input.leadId ? eq(activities.leadId, input.leadId) : undefined,
        input.personId ? eq(activities.personId, input.personId) : undefined,
        input.companyId ? eq(activities.companyId, input.companyId) : undefined,
        input.taskId ? eq(activities.taskId, input.taskId) : undefined,
        input.xrmRecordId ? eq(activities.xrmRecordId, input.xrmRecordId) : undefined,
        input.channel ? eq(activities.channel, input.channel as typeof activities.$inferSelect.channel) : undefined,
        input.direction ? eq(activities.direction, input.direction as typeof activities.$inferSelect.direction) : undefined,
        input.threadId ? eq(activities.providerThreadId, input.threadId) : undefined,
        input.threadType ? sql`${activities.metadata}->>'threadType' = ${input.threadType}` : undefined,
        input.run ? sql`${activities.metadata}->>'run' = ${input.run}` : undefined,
        since ? gte(activities.occurredAt, since) : undefined,
        until ? lte(activities.occurredAt, until) : undefined,
        query
      ].filter((condition): condition is NonNullable<typeof condition> => condition !== undefined);

      return db.query.activities.findMany({
        where: and(...conditions),
        with: { lead: true, person: true, company: true, task: true, assignment: true, xrmRecord: true },
        orderBy: [desc(activities.occurredAt)],
        limit: input.limit ?? 100
      });
    },

    async addNote(input: {
      leadId?: string | undefined;
      personId?: string | undefined;
      companyId?: string | undefined;
      taskId?: string | undefined;
      xrmRecordId?: string | undefined;
      subject?: string | undefined;
      body: string;
      idempotencyKey?: string | undefined;
      metadata?: Record<string, unknown> | undefined;
      occurredAt?: string | undefined;
    }) {
      return this.logActivity({
        ...input,
        type: "manual_note",
        channel: "manual",
        direction: "internal"
      });
    },

    async search(input: { query: string; limit?: number | undefined }) {
      const limit = input.limit ?? 25;
      const [leadResults, peopleResults, companyResults, taskResults, eventResults] = await Promise.all([
        this.listLeads({ query: input.query, limit }),
        this.listPeople({ query: input.query, limit }),
        this.listCompanies({ query: input.query, limit }),
        this.listTasks({ query: input.query, limit }),
        this.listActivities({ query: input.query, limit })
      ]);

      return {
        query: input.query,
        leads: leadResults,
        people: peopleResults,
        companies: companyResults,
        tasks: taskResults,
        events: eventResults
      };
    },

    async listViews(input: { objectType?: string | undefined; templateKey?: string | undefined; limit?: number | undefined } = {}) {
      const parsedObjectType = input.objectType ? viewObjectTypeSchema.parse(input.objectType) : undefined;
      const parsedTemplateKey = input.templateKey ? templateKeySchema.parse(input.templateKey) : undefined;
      return db.query.viewDefinitions.findMany({
        where: and(
          parsedObjectType ? eq(viewDefinitions.objectType, parsedObjectType) : undefined,
          parsedTemplateKey ? eq(viewDefinitions.templateKey, parsedTemplateKey) : undefined
        ),
        with: { createdByAgent: true },
        orderBy: [desc(viewDefinitions.isDefault), asc(viewDefinitions.displayOrder), desc(viewDefinitions.updatedAt)],
        limit: input.limit ?? 100
      });
    },

    async getView(input: { viewId?: string | undefined; key?: string | undefined }) {
      if (!input.viewId && !input.key) {
        throw new Error("view_identifier_required");
      }

      return db.query.viewDefinitions.findFirst({
        where:
          input.viewId && uuidPattern.test(input.viewId)
            ? eq(viewDefinitions.id, input.viewId)
            : eq(viewDefinitions.key, input.key ?? input.viewId ?? ""),
        with: { createdByAgent: true }
      });
    },

    async createView(input: unknown) {
      const parsed = normalizeViewConfig(viewDefinitionInputSchema.parse(input));
      const [created] = await db
        .insert(viewDefinitions)
        .values({
          key: parsed.key,
          name: parsed.name,
          description: parsed.description,
          objectType: parsed.objectType,
          templateKey: parsed.templateKey,
          layout: parsed.layout,
          columns: parsed.columns,
          filters: parsed.filters,
          sort: parsed.sort,
          groupBy: parsed.groupBy,
          placement: parsed.placement,
          displayOrder: parsed.displayOrder,
          audience: parsed.audience,
          visibleWhen: parsed.visibleWhen,
          isDefault: parsed.isDefault,
          createdByAgentId: parsed.createdByAgentId
        })
        .returning();
      return created;
    },

    async updateView(input: { viewId?: string | undefined; key?: string | undefined; patch: unknown }) {
      const existing = await this.getView(input);
      if (!existing) {
        return undefined;
      }

      const parsed = normalizeViewPatch(viewObjectTypeSchema.parse(existing.objectType), viewDefinitionUpdateSchema.parse(input.patch));
      const [updated] = await db
        .update(viewDefinitions)
        .set({
          name: parsed.name,
          description: parsed.description,
          objectType: parsed.objectType,
          templateKey: parsed.templateKey,
          layout: parsed.layout,
          columns: parsed.columns,
          filters: parsed.filters,
          sort: parsed.sort,
          groupBy: parsed.groupBy,
          placement: parsed.placement,
          displayOrder: parsed.displayOrder,
          audience: parsed.audience,
          visibleWhen: parsed.visibleWhen,
          isDefault: parsed.isDefault,
          updatedAt: new Date()
        })
        .where(eq(viewDefinitions.id, existing.id))
        .returning();
      return updated;
    },

    async deleteView(input: { viewId?: string | undefined; key?: string | undefined }) {
      const existing = await this.getView(input);
      if (!existing) {
        return { deleted: false, viewId: input.viewId ?? null, key: input.key ?? null };
      }

      const deleted = await db.delete(viewDefinitions).where(eq(viewDefinitions.id, existing.id)).returning({ id: viewDefinitions.id });
      return {
        deleted: deleted.length > 0,
        viewId: existing.id,
        key: existing.key
      };
    },

    async runView(input: unknown) {
      const parsed = viewRunInputSchema.parse(input);
      const view = await this.getView(parsed);
      if (!view) {
        throw new Error("view_not_found");
      }

      const objectType = viewObjectTypeSchema.parse(view.objectType);
      const columns = parseViewColumns(view.columns, objectType);
      const filters = [
        ...parseViewFilters(view.filters, objectType),
        ...parseViewFilters(parsed.filters ?? [], objectType)
      ];
      const sort = parsed.sort ? parseViewSort(parsed.sort, objectType) : parseViewSort(view.sort, objectType);
      const limit = parsed.limit ?? 100;
      const sourceLimit = Math.max(limit, 500);
      const rows: unknown[] = await this.getViewRows(objectType, sourceLimit);
      const result = runViewPipeline(rows, filters, sort, limit, parsed.q);

      return {
        view: {
          id: view.id,
          key: view.key,
          name: view.name,
          objectType,
          templateKey: view.templateKey,
          layout: view.layout,
          columns,
          filters,
          sort,
          groupBy: view.groupBy,
          placement: view.placement,
          displayOrder: view.displayOrder,
          audience: view.audience,
          visibleWhen: view.visibleWhen,
          isDefault: view.isDefault
        },
        total: result.total,
        returned: result.rows.length,
        rows: result.rows
      };
    },

    async getViewRows(objectType: ViewObjectType, limit = 500) {
      const objectTypeRecord = await db.query.xrmObjectTypes.findFirst({ where: eq(xrmObjectTypes.slug, objectType) });
      if (objectTypeRecord) {
        const records = await db.query.xrmRecords.findMany({
          where: and(eq(xrmRecords.objectTypeId, objectTypeRecord.id), isNull(xrmRecords.deletedAt)),
          with: {
            objectType: true,
            tasks: true,
            activities: true,
            sourceRelationships: { with: { relationshipType: true, targetRecord: true } },
            targetRelationships: { with: { relationshipType: true, sourceRecord: true } }
          },
          orderBy: [desc(xrmRecords.updatedAt)],
          limit
        });
        if (records.length > 0 || !isLegacyViewObjectType(objectType)) {
          return records.map(toXrmViewRow);
        }
      }

      switch (objectType) {
        case "lead":
          return (await this.listLeads({ limit })).map((row) => withLegacyViewLink(row, "lead"));
        case "person":
          return (await this.listPeople({ limit })).map((row) => withLegacyViewLink(row, "person"));
        case "company":
          return (await this.listCompanies({ limit })).map((row) => withLegacyViewLink(row, "company"));
        case "task":
          return (await this.listTasks({ limit })).map((row) => withLegacyViewLink(row, "task"));
        case "event":
          return (await this.listActivities({ limit })).map((row) => withLegacyViewLink(row, "event"));
        default:
          return [];
      }
    },

    async logActivity(input: unknown) {
      const parsed = createActivitySchema.parse(input);
      return db.transaction(async (tx) => {
        const idempotencyKey = parsed.idempotencyKey ?? parsed.externalId;
        const existing =
          idempotencyKey !== undefined
            ? await tx.query.activities.findFirst({
                where: or(eq(activities.idempotencyKey, idempotencyKey), eq(activities.externalId, idempotencyKey))
              })
            : undefined;

        if (existing) {
          return existing;
        }

        const links = await resolveActivityLinks(tx, parsed);
        const [created] = await tx
          .insert(activities)
          .values({
            leadId: links.leadId,
            personId: links.personId,
            companyId: links.companyId,
            taskId: links.taskId,
            xrmRecordId: links.xrmRecordId,
            assignmentId: parsed.assignmentId,
            type: parsed.type,
            channel: parsed.channel,
            direction: parsed.direction,
            subject: parsed.subject,
            body: parsed.body,
            providerThreadId: parsed.providerThreadId,
            providerMessageId: parsed.providerMessageId,
            externalId: parsed.externalId,
            externalUrl: parsed.externalUrl,
            idempotencyKey,
            metadata: parsed.metadata ?? {},
            occurredAt: parsed.occurredAt ? new Date(parsed.occurredAt) : undefined
          })
          .returning();
        return created;
      });
    },

    async listLeadActivities(leadId: string, limit = 100) {
      return db.query.activities.findMany({
        where: eq(activities.leadId, leadId),
        with: { person: true, company: true, task: true, assignment: true },
        orderBy: [desc(activities.occurredAt)],
        limit
      });
    },

    async listEventTypes() {
      return db.query.eventTypes.findMany({ orderBy: [desc(eventTypes.updatedAt)] });
    },

    async createEventType(input: unknown) {
      const parsed = z.object({
        name: z.string().min(1),
        slug: z.string().min(1),
        description: z.string().optional(),
        durationMinutes: z.number().int().min(5),
        bufferBeforeMinutes: z.number().int().default(0),
        bufferAfterMinutes: z.number().int().default(0),
        bookingWindowDays: z.number().int().default(30)
      }).parse(input);

      const [created] = await db.insert(eventTypes).values(parsed).returning();
      return created;
    },

    async getAvailability(slug: string) {
      const eventType = await db.query.eventTypes.findFirst({
        where: eq(eventTypes.slug, slug)
      });

      if (!eventType) {
        throw new Error("event_type_not_found");
      }

      const now = new Date();
      const windowEnd = new Date(now.getTime() + eventType.bookingWindowDays * 24 * 60 * 60 * 1000);
      const existingBookings = await db.query.bookings.findMany({
        where: and(gte(bookings.startsAt, now), lte(bookings.startsAt, windowEnd))
      });

      const slots: Array<{ startsAt: string; endsAt: string }> = [];
      const durationMs = eventType.durationMinutes * 60 * 1000;
      const bufferBeforeMs = eventType.bufferBeforeMinutes * 60 * 1000;
      const bufferAfterMs = eventType.bufferAfterMinutes * 60 * 1000;

      for (let day = 0; day < eventType.bookingWindowDays && slots.length < 60; day += 1) {
        const date = new Date(now.getTime() + day * 24 * 60 * 60 * 1000);
        const weekday = date.getUTCDay();
        if (weekday === 0 || weekday === 6) {
          continue;
        }

        for (let hour = 9; hour < 17 && slots.length < 60; hour += 1) {
          const startsAt = new Date(Date.UTC(date.getUTCFullYear(), date.getUTCMonth(), date.getUTCDate(), hour, 0, 0));
          const endsAt = new Date(startsAt.getTime() + durationMs);
          if (startsAt <= now) {
            continue;
          }

          const blocked = existingBookings.some((booking) => {
            const busyStart = new Date(booking.startsAt.getTime() - bufferBeforeMs);
            const busyEnd = new Date(booking.endsAt.getTime() + bufferAfterMs);
            return startsAt < busyEnd && endsAt > busyStart;
          });

          if (!blocked) {
            slots.push({ startsAt: startsAt.toISOString(), endsAt: endsAt.toISOString() });
          }
        }
      }

      return {
        eventType,
        slots
      };
    },

    async createBooking(slug: string, input: unknown) {
      const parsed = z.object({
        startsAt: z.string().datetime(),
        attendeeName: z.string().min(1),
        attendeeEmail: z.string().email(),
        leadId: z.string().uuid().optional()
      }).parse(input);

      const eventType = await db.query.eventTypes.findFirst({ where: eq(eventTypes.slug, slug) });
      if (!eventType) {
        throw new Error("event_type_not_found");
      }

      const startsAt = new Date(parsed.startsAt);
      const endsAt = new Date(startsAt.getTime() + eventType.durationMinutes * 60 * 1000);

      return db.transaction(async (tx) => {
        const conflicts = await tx.query.bookings.findMany({
          where: and(gte(bookings.startsAt, startsAt), lte(bookings.startsAt, endsAt))
        });
        if (conflicts.length > 0) {
          throw new Error("slot_conflict");
        }

        const [booking] = await tx
          .insert(bookings)
          .values({
            eventTypeId: eventType.id,
            leadId: parsed.leadId,
            startsAt,
            endsAt,
            attendeeName: parsed.attendeeName,
            attendeeEmail: parsed.attendeeEmail
          })
          .returning();

        if (parsed.leadId && booking) {
          await tx.insert(activities).values({
            leadId: parsed.leadId,
            type: "meeting_booked",
            channel: "scheduler",
            direction: "internal",
            body: `Booked ${eventType.name} with ${parsed.attendeeName} at ${startsAt.toISOString()}`
          });
        }

        return booking;
      });
    },

    async getBackupHealth() {
      const latest = await db.query.backupRuns.findFirst({
        orderBy: [desc(backupRuns.startedAt)]
      });
      const stale =
        !latest?.finishedAt ||
        latest.status !== "succeeded" ||
        Date.now() - latest.finishedAt.getTime() > 26 * 60 * 60 * 1000;

      return {
        required: backupsRequired,
        latestStatus: latest?.status ?? (backupsRequired ? "missing" : "not_configured"),
        latestFinishedAt: latest?.finishedAt ?? null,
        degraded: backupsRequired && stale
      };
    },

    async recordAgentAction(input: {
      agentId?: string | undefined;
      toolName: string;
      inputJson?: unknown;
      resultJson?: unknown;
      approvalId?: string | undefined;
      status: string;
    }) {
      const [created] = await db
        .insert(agentActions)
        .values({
          agentId: input.agentId,
          toolName: input.toolName,
          inputJson: input.inputJson ?? {},
          resultJson: input.resultJson ?? {},
          approvalId: input.approvalId,
          status: input.status
        })
        .returning();
      return created;
    },

    async createApproval(input: unknown) {
      const parsed = z.object({
        agentId: z.string().uuid().optional(),
        operation: z.string().min(1),
        reason: z.string().optional(),
        payloadJson: z.unknown().default({})
      }).parse(input);

      const [created] = await db
        .insert(approvals)
        .values({
          agentId: parsed.agentId,
          operation: parsed.operation,
          reason: parsed.reason,
          payloadJson: parsed.payloadJson
        })
        .returning();
      return created;
    },

    async listBookings() {
      return db.query.bookings.findMany({ orderBy: [desc(bookings.startsAt)] });
    }
  };
}

export type CrmServices = ReturnType<typeof createCrmServices>;
