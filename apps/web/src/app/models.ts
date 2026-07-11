import type { JobWorkflowState } from "@oxrm/shared";

export interface Metric {
  label: string;
  value: string;
  tone: "neutral" | "good" | "warn";
}

export type WorkspaceMode = "job_search" | "outreach";

export interface NavDefinition {
  label: NavItem;
  path: string;
}

export interface WorkspaceUiConfig {
  mode: WorkspaceMode;
  nav: NavDefinition[];
  primaryAction: {
    label: string;
    objectType: string;
  };
  terminology: Record<string, string>;
  stages: string[];
  routes: Record<string, string>;
}

export interface WorkspaceBootstrap {
  mode: WorkspaceMode;
  label: string;
  templateKey: WorkspaceMode;
  demo: {
    enabled: boolean;
    guideVersion: number;
    readOnly: boolean;
    resettable: boolean;
  };
}

export interface FilterOption {
  label: string;
  value: string;
}

export interface FilterControl {
  key: string;
  label: string;
  value: string;
  defaultValue: string;
  options: FilterOption[];
  more?: boolean;
}

export interface FilterChange {
  key: string;
  value: string;
}

export interface PageResult<T> {
  items: T[];
  total: number;
  shown: number;
  page: number;
  pageSize: number;
  pageCount: number;
  start: number;
  end: number;
  hasNext: boolean;
}

export interface ProductActionItem {
  kind: "task" | "suggestion" | "application" | "lead";
  id: string;
  title: string;
  context: string;
  dueAt?: string | null | undefined;
  badge?: string | undefined;
  sortDate: number;
  sortBucket: number;
}

export interface ProductStageGroup {
  label: string;
  rows: Array<Record<string, unknown>>;
}

export interface OutreachPipelineRow extends Record<string, unknown> {
  id: string;
  name: string;
  role: string;
  company: string;
  stage: string;
  nextAction: string;
  lastContact: string;
  channel: string;
  badges: string[];
  record: XrmRecord;
}

export interface OutreachPersonRow {
  id: string;
  name: string;
  role: string;
  company: string;
  lastContact: string;
  activeOutreach: number;
  record: XrmRecord;
}

export interface OutreachCompanyRow {
  id: string;
  company: string;
  domain: string;
  activePeople: number;
  activeLeads: number;
  lastContact: string;
  nextAction: string;
  record: XrmRecord;
}

export interface LeadRow {
  id: string;
  fullName: string;
  company?: string | null;
  title?: string | null;
  linkedinUrl?: string | null;
  salesnavUrl?: string | null;
  email?: string | null;
  phone?: string | null;
  location?: string | null;
  source?: string | null;
  notes?: string | null;
  createdAt?: string | null;
  updatedAt: string;
  tasks?: TaskRow[];
}

export interface TaskRow {
  id: string;
  title: string;
  description?: string | null;
  status: TaskStatus;
  type: TaskType;
  priority: number;
  dueAt?: string | null;
  idempotencyKey?: string | null;
  metadata?: Record<string, unknown> | null;
  leadId?: string | null;
  personId?: string | null;
  companyId?: string | null;
  assignmentId?: string | null;
  xrmRecordId?: string | null;
  lead?: LeadRow | null;
  person?: { id: string; fullName: string } | null;
  company?: { id: string; name: string } | null;
  xrmRecord?: Pick<XrmRecord, "id" | "displayName" | "externalKey" | "fields" | "metadata"> | null;
  createdAt?: string | null;
  updatedAt?: string | null;
}

export interface EventRow {
  id: string;
  type: string;
  channel: string;
  direction: string;
  subject?: string | null;
  body?: string | null;
  providerThreadId?: string | null;
  providerMessageId?: string | null;
  externalId?: string | null;
  externalUrl?: string | null;
  metadata?: EventMetadata | null;
  occurredAt: string;
  leadId?: string | null;
  personId?: string | null;
  companyId?: string | null;
  taskId?: string | null;
  xrmRecordId?: string | null;
  lead?: LeadRow | null;
  task?: TaskRow | null;
  person?: { id: string; fullName: string } | null;
  company?: { id: string; name: string } | null;
  xrmRecord?: Pick<XrmRecord, "id" | "displayName" | "externalKey" | "fields" | "metadata"> | null;
}

export interface EventMetadata extends Record<string, unknown> {
  noteStatus?: "confirmed_sent" | "no_note" | "unconfirmed";
  proposedNote?: string;
  linkedinResult?: string;
  sourceQuery?: string;
  searchPage?: number;
  auditDirectory?: string;
  rowText?: string;
  profileUrl?: string;
  nextActionKind?: string;
}

export interface ViewDefinition {
  id: string;
  key: string;
  name: string;
  description?: string | null;
  objectType: string;
  templateKey?: string | null;
  layout: "table" | "cards" | "timeline" | "board" | "queue";
  columns: string[];
  filters: Array<Record<string, unknown>>;
  sort: Array<Record<string, unknown>>;
  groupBy?: string | null;
  placement?: "summary" | "main" | "secondary" | "sidebar" | "hidden";
  displayOrder?: number;
  audience?: "default" | "power" | "hidden" | "mcp";
  visibleWhen?: Record<string, unknown>;
  isDefault: boolean;
}

export interface ViewRunResult {
  view: ViewDefinition;
  total: number;
  returned: number;
  rows: Array<ViewRow>;
}

export interface ViewRow extends Record<string, unknown> {
  _links?: {
    self?: {
      kind: DetailSelection["kind"] | "person" | "company";
      id: string;
      objectType?: string;
    };
  };
}

export interface ViewRunOptions {
  q?: string;
  sort?: string;
  dir?: "asc" | "desc";
  filters?: Array<Record<string, unknown>>;
  limit?: number;
}

export interface XrmObjectType {
  id: string;
  slug: string;
  label: string;
  pluralLabel?: string | null;
  displayField: string;
  templateKey?: string | null;
  fields?: Array<{
    key: string;
    label: string;
    dataType: string;
    required?: boolean;
    indexed?: boolean;
    searchable?: boolean;
    displayOrder?: number;
    summaryRank?: number | null;
    isPrimary?: boolean;
    options?: Array<Record<string, unknown>>;
    config?: Record<string, unknown>;
  }>;
  fieldMappings?: XrmFieldMapping[];
}

export interface XrmRecordInput {
  objectType: string;
  recordId?: string;
  displayName?: string;
  externalKey?: string;
  fields: Record<string, unknown>;
  status?: string;
  source?: string;
  metadata?: Record<string, unknown> | null;
}

export interface XrmFieldMapping {
  id: string;
  fieldKey: string;
  confidence: number;
  semanticField?: {
    key: string;
    label: string;
    dataType: string;
  } | null;
}

export interface XrmRelationshipRow {
  id: string;
  relationshipType?: { key: string; label: string; inverseLabel?: string | null } | null;
  sourceRecord?: Pick<XrmRecord, "id" | "displayName" | "objectType"> | null;
  targetRecord?: Pick<XrmRecord, "id" | "displayName" | "objectType"> | null;
}

export interface XrmRecord {
  id: string;
  objectType?: XrmObjectType | null;
  displayName: string;
  externalKey?: string | null;
  fields: Record<string, unknown>;
  status: string;
  source?: string | null;
  metadata?: Record<string, unknown> | null;
  sourceRelationships?: XrmRelationshipRow[];
  targetRelationships?: XrmRelationshipRow[];
  files?: XrmFile[];
  tasks?: TaskRow[];
  activities?: EventRow[];
  createdAt?: string | null;
  updatedAt?: string | null;
}

export interface XrmFile {
  id: string;
  recordId: string;
  kind: string;
  title: string;
  path: string;
  mimeType?: string | null;
  size?: number | null;
  checksum?: string | null;
  metadata?: Record<string, unknown>;
  createdAt?: string | null;
  updatedAt?: string | null;
}

export interface WorkspaceLayout {
  mode?: WorkspaceMode;
  label?: string;
  templateKey?: WorkspaceMode;
  template: {
    key: string;
    label: string;
  };
  objectTypes: XrmObjectType[];
  summary: Array<{ key: string; label: string; objectType: string; value: number }>;
  views: {
    summary: ViewRunResult[];
    main: ViewRunResult[];
    secondary: ViewRunResult[];
    sidebar: ViewRunResult[];
  };
}

export interface JobWorkflowResponse {
  job: XrmRecord;
  linkedApplication: XrmRecord | null;
  workflow: JobWorkflowState;
}

export interface JobSearchSetupSourceInput {
  title: string;
  channel: "job_board" | "career_page" | "email" | "referral" | "manual" | "browser" | "csv" | "api";
  sourceUrl?: string;
  cadence: string;
  importInstructions?: string;
  privacyNotes?: string;
}

export interface JobSearchSetupActionInput {
  actionKey: string;
  title?: string;
  instructions?: string;
  requiredContext: string[];
  outputContract: string[];
  writesTo: string[];
  approvalPolicy?: string;
  status?: string;
  customized?: boolean;
}

export interface JobSearchSetupInput {
  sources: JobSearchSetupSourceInput[];
  cvStrategy: {
    mode: "master" | "master_plus_variants" | "role_specific" | "manual";
    baseCvPath?: string;
    variantPolicy?: string;
    editorInstructions?: string;
  };
  coverLetterStrategy: {
    mode: "never" | "high_fit_only" | "every_application" | "manual";
    threshold: number;
    templatePath?: string;
    editorInstructions?: string;
  };
  fitRubric: {
    mode: "manual" | "llm_assisted" | "automatic_suggestion";
    threshold: number;
    mustHave: string[];
    niceToHave: string[];
    exclusions: string[];
    instructions?: string;
  };
  automationPolicy: {
    level: "manual" | "suggest_only" | "draft_documents" | "import_and_score";
    approvalRequired: boolean;
    allowedActions: string[];
  };
  schedule: {
    importCadence: string;
    reviewCadence: string;
    timezone: string;
  };
  notificationPolicy: {
    channels: string[];
    digestCadence: string;
    instructions?: string;
  };
  actions: JobSearchSetupActionInput[];
  notes?: string;
}

export interface JobSearchSetupTodo {
  key: string;
  category: string;
  severity: "blocking" | "warning" | "suggestion";
  owner: "human" | "agent" | "system";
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

export interface JobSearchSetupSummary {
  configured: boolean;
  templateKey: "job_search";
  profile: XrmRecord | null;
  sources: XrmRecord[];
  timers: XrmRecord[];
  blueprints: XrmRecord[];
  actions?: XrmRecord[];
  views: ViewDefinition[];
  cvStrategy: XrmRecord | null;
  coverLetterStrategy: XrmRecord | null;
  fitRubric: XrmRecord | null;
  followUpStrategy: XrmRecord | null;
  playbookText: string;
  agentPrompt: string;
  gaps: string[];
  readinessScore: number;
  todos: JobSearchSetupTodo[];
  warnings: JobSearchSetupWarning[];
  agentDirections: string[];
  nextAction: string;
  suggestedPrompt: string;
  nextSteps: string[];
}

export type NavItem =
  | "Today"
  | "Setup"
  | "Source Inbox"
  | "Fit Review"
  | "Applications"
  | "Jobs"
  | "Packets"
  | "CV Bank"
  | "Ledger"
  | "Actions"
  | "Contacts"
  | "Agreement"
  | "Pipeline"
  | "People"
  | "Companies"
  | "Settings"
  | "Advanced"
  | "Views"
  | "Records"
  | "Start"
  | "Dashboard"
  | "Workspace"
  | "Queue"
  | "Timeline";
export type TaskStatus = "open" | "in_progress" | "blocked" | "done" | "canceled";
export type TaskType = "outreach" | "follow_up" | "research" | "data_cleanup" | "approval" | "manual";

export type DetailSelection =
  | { kind: "lead"; item: LeadRow }
  | { kind: "task"; item: TaskRow }
  | { kind: "event"; item: EventRow }
  | { kind: "record"; item: XrmRecord };

export interface LeadEditForm {
  fullName: string;
  company: string;
  title: string;
  email: string;
  phone: string;
  location: string;
  linkedinUrl: string;
  salesnavUrl: string;
  source: string;
  notes: string;
}

export interface TaskEditForm {
  title: string;
  description: string;
  status: TaskStatus;
  type: TaskType;
  priority: number;
  dueAt: string;
}

export interface HealthResponse {
  status: "ok" | "degraded";
  backup?: {
    required: boolean;
    latestStatus: string;
    latestFinishedAt: string | null;
    degraded: boolean;
  };
}
