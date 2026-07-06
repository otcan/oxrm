import { CommonModule } from "@angular/common";
import { ChangeDetectionStrategy, Component, EventEmitter, Input, OnChanges, Output, SimpleChanges } from "@angular/core";
import { FormsModule } from "@angular/forms";
import { JobSearchSetupActionInput, JobSearchSetupInput, JobSearchSetupSourceInput, JobSearchSetupSummary, JobSearchSetupTodo, XrmRecord } from "./models";

@Component({
  selector: "oc-job-search-setup-page",
  standalone: true,
  imports: [CommonModule, FormsModule],
  template: `
    <section class="setup-page">
      <div class="setup-status panel">
        <div>
          <span>Status</span>
          <strong>{{ summary?.configured ? "Configured" : "Needs setup" }}</strong>
        </div>
        <div>
          <span>Readiness</span>
          <strong>{{ summary?.readinessScore ?? 0 }}%</strong>
        </div>
        <div>
          <span>Sources</span>
          <strong>{{ summary?.sources?.length || form.sources.length }}</strong>
        </div>
        <div>
          <span>Blueprints</span>
          <strong>{{ summary?.blueprints?.length || 0 }}</strong>
        </div>
        <div>
          <span>Timers</span>
          <strong>{{ summary?.timers?.length || 0 }}</strong>
        </div>
      </div>

      <section class="panel setup-readiness-panel">
        <header class="setup-section-header">
          <div>
            <h2>Setup todos</h2>
            <p>{{ summary?.nextAction || "Save setup to generate agent-ready next actions." }}</p>
          </div>
        </header>

        @if (summary?.todos?.length) {
          <div class="setup-todo-list">
            @for (todo of summary?.todos; track todo.key) {
              <article class="setup-todo-item" [class.blocking]="todo.severity === 'blocking'" [class.suggestion]="todo.severity === 'suggestion'">
                <div>
                  <span>{{ todo.severity }} · {{ todo.owner }} · {{ todo.category }}</span>
                  <strong>{{ todo.title }}</strong>
                  <p>{{ todo.why }}</p>
                  <p>{{ todo.suggestedAction }}</p>
                </div>
              </article>
            }
          </div>
        } @else {
          <div class="empty">No setup todos. Run the daily agent loop and keep external actions approval-gated.</div>
        }
      </section>

      <section class="setup-layout">
        <form class="panel setup-form" (ngSubmit)="save()">
          <header class="setup-section-header">
            <div>
              <h2>Job search setup</h2>
              <p>Configure the XRM records an assistant reads before importing jobs, scoring fit, drafting documents, or creating follow-ups.</p>
            </div>
            <button type="submit" class="primary" [disabled]="saving">{{ saving ? "Saving" : "Save setup" }}</button>
          </header>

          <section class="setup-section">
            <div class="setup-section-title">
              <h3>Sources</h3>
              <button type="button" (click)="addSource()">Add source</button>
            </div>
            <div class="source-editor-list">
              @for (source of form.sources; track source; let index = $index) {
                <div class="source-editor-row">
                  <label>
                    Name
                    <input [(ngModel)]="source.title" [name]="'source-title-' + index">
                  </label>
                  <label>
                    Channel
                    <select [(ngModel)]="source.channel" [name]="'source-channel-' + index">
                      <option value="job_board">Job board</option>
                      <option value="career_page">Career page</option>
                      <option value="email">Email</option>
                      <option value="referral">Referral</option>
                      <option value="browser">Browser</option>
                      <option value="csv">CSV</option>
                      <option value="api">API</option>
                      <option value="manual">Manual</option>
                    </select>
                  </label>
                  <label>
                    Cadence
                    <input [(ngModel)]="source.cadence" [name]="'source-cadence-' + index">
                  </label>
                  <label>
                    URL
                    <input [(ngModel)]="source.sourceUrl" [name]="'source-url-' + index">
                  </label>
                  <label class="wide">
                    Import instructions
                    <textarea [(ngModel)]="source.importInstructions" [name]="'source-import-' + index"></textarea>
                  </label>
                  <div class="source-row-actions">
                    <button type="button" (click)="removeSource(index)">Remove</button>
                  </div>
                </div>
              } @empty {
                <div class="empty">No sources yet. Add only the job boards, career pages, inboxes, CSVs, or manual URLs you actually want this workspace to track.</div>
              }
            </div>
          </section>

          <section class="setup-section">
            <div class="setup-section-title">
              <h3>Documents</h3>
            </div>
            <div class="setup-two-column">
              <label>
                CV mode
                <select [(ngModel)]="form.cvStrategy.mode" name="cvMode">
                  <option value="master">Master CV only</option>
                  <option value="master_plus_variants">Master plus variants</option>
                  <option value="role_specific">Role specific</option>
                  <option value="manual">Manual</option>
                </select>
              </label>
              <label>
                Base CV path
                <input [(ngModel)]="form.cvStrategy.baseCvPath" name="baseCvPath">
              </label>
              <label class="wide">
                CV editing policy
                <textarea [(ngModel)]="form.cvStrategy.editorInstructions" name="cvEditorInstructions"></textarea>
              </label>
              <label>
                Cover letter mode
                <select [(ngModel)]="form.coverLetterStrategy.mode" name="coverLetterMode">
                  <option value="never">Never</option>
                  <option value="high_fit_only">High fit only</option>
                  <option value="every_application">Every application</option>
                  <option value="manual">Manual</option>
                </select>
              </label>
              <label>
                Cover letter threshold
                <input type="number" min="0" max="100" [(ngModel)]="form.coverLetterStrategy.threshold" name="coverLetterThreshold">
              </label>
              <label>
                Cover template path
                <input [(ngModel)]="form.coverLetterStrategy.templatePath" name="coverTemplatePath">
              </label>
              <label class="wide">
                Cover letter instructions
                <textarea [(ngModel)]="form.coverLetterStrategy.editorInstructions" name="coverLetterInstructions"></textarea>
              </label>
            </div>
          </section>

          <section class="setup-section">
            <div class="setup-section-title">
              <h3>Fit rubric</h3>
            </div>
            <div class="setup-two-column">
              <label>
                Scoring mode
                <select [(ngModel)]="form.fitRubric.mode" name="fitMode">
                  <option value="manual">Manual</option>
                  <option value="llm_assisted">LLM assisted</option>
                  <option value="automatic_suggestion">Automatic suggestion</option>
                </select>
              </label>
              <label>
                High-fit threshold
                <input type="number" min="0" max="100" [(ngModel)]="form.fitRubric.threshold" name="fitThreshold">
              </label>
              <label>
                Must have
                <textarea [ngModel]="listText(form.fitRubric.mustHave)" (ngModelChange)="form.fitRubric.mustHave = textList($event)" name="mustHave"></textarea>
              </label>
              <label>
                Nice to have
                <textarea [ngModel]="listText(form.fitRubric.niceToHave)" (ngModelChange)="form.fitRubric.niceToHave = textList($event)" name="niceToHave"></textarea>
              </label>
              <label>
                Exclusions
                <textarea [ngModel]="listText(form.fitRubric.exclusions)" (ngModelChange)="form.fitRubric.exclusions = textList($event)" name="exclusions"></textarea>
              </label>
              <label>
                Scoring discipline
                <textarea [(ngModel)]="form.fitRubric.instructions" name="fitInstructions"></textarea>
              </label>
            </div>
          </section>

          <section class="setup-section">
            <div class="setup-section-title">
              <h3>Actions</h3>
            </div>
            <div class="action-editor-list">
              @for (action of form.actions; track action.actionKey; let index = $index) {
                <article class="action-editor-row">
                  <header>
                    <div>
                      <span>{{ action.actionKey }}</span>
                      <strong>{{ action.title || action.actionKey }}</strong>
                    </div>
                    @if (action.customized) {
                      <small>Customized</small>
                    }
                  </header>
                  <label class="wide">
                    Instructions
                    <textarea [(ngModel)]="action.instructions" [name]="'action-instructions-' + index"></textarea>
                  </label>
                  <div class="setup-two-column">
                    <label>
                      Required context
                      <textarea [ngModel]="listText(action.requiredContext)" (ngModelChange)="action.requiredContext = textList($event)" [name]="'action-context-' + index"></textarea>
                    </label>
                    <label>
                      Output contract
                      <textarea [ngModel]="listText(action.outputContract)" (ngModelChange)="action.outputContract = textList($event)" [name]="'action-output-' + index"></textarea>
                    </label>
                    <label>
                      Writes to
                      <textarea [ngModel]="listText(action.writesTo)" (ngModelChange)="action.writesTo = textList($event)" [name]="'action-writes-' + index"></textarea>
                    </label>
                    <label>
                      Approval policy
                      <textarea [(ngModel)]="action.approvalPolicy" [name]="'action-approval-' + index"></textarea>
                    </label>
                  </div>
                </article>
              }
            </div>
          </section>

          <section class="setup-section">
            <div class="setup-section-title">
              <h3>Automation boundaries</h3>
            </div>
            <div class="setup-two-column">
              <label>
                Level
                <select [(ngModel)]="form.automationPolicy.level" name="automationLevel">
                  <option value="manual">Manual</option>
                  <option value="suggest_only">Suggest only</option>
                  <option value="draft_documents">Draft documents</option>
                  <option value="import_and_score">Import and score</option>
                </select>
              </label>
              <label>
                Import cadence
                <input [(ngModel)]="form.schedule.importCadence" name="importCadence">
              </label>
              <label>
                Review cadence
                <input [(ngModel)]="form.schedule.reviewCadence" name="reviewCadence">
              </label>
              <label>
                Timezone
                <input [(ngModel)]="form.schedule.timezone" name="timezone">
              </label>
              <label class="checkbox-row wide">
                <input type="checkbox" [(ngModel)]="form.automationPolicy.approvalRequired" name="approvalRequired">
                Require human approval for external action
              </label>
              <label class="wide">
                Notifications
                <input [ngModel]="listText(form.notificationPolicy.channels)" (ngModelChange)="form.notificationPolicy.channels = textList($event)" name="notificationChannels">
              </label>
            </div>
          </section>

          @if (error) {
            <div class="empty error">{{ error }}</div>
          }
        </form>

        <aside class="setup-side">
          <section class="panel setup-record-panel">
            <h2>Generated records</h2>
            <div class="setup-record-list">
              @for (record of visibleRecords(); track record.id) {
                <div>
                  <span>{{ record.objectType?.label || record.objectType?.slug || "Record" }}</span>
                  <strong>{{ record.displayName }}</strong>
                  <small>{{ field(record, "status", record.status) }}</small>
                </div>
              }
            </div>
          </section>

          <section class="panel setup-playbook-panel">
            <h2>Agent directions</h2>
            <ul class="setup-agent-directions">
              @for (direction of summary?.agentDirections || []; track direction) {
                <li>{{ direction }}</li>
              }
            </ul>
          </section>

          <section class="panel setup-playbook-panel">
            <h2>Copyable prompt</h2>
            <pre>{{ summary?.suggestedPrompt || "Save setup to generate a setup-aware agent prompt." }}</pre>
          </section>

          <section class="panel setup-playbook-panel">
            <h2>Agent prompt</h2>
            <pre>{{ summary?.agentPrompt || "Save setup to generate the agent prompt." }}</pre>
          </section>

          <section class="panel setup-playbook-panel">
            <h2>Playbook</h2>
            <pre>{{ summary?.playbookText || "Save setup to generate the playbook." }}</pre>
          </section>
        </aside>
      </section>
    </section>
  `,
  changeDetection: ChangeDetectionStrategy.OnPush
})
export class JobSearchSetupPageComponent implements OnChanges {
  @Input() summary: JobSearchSetupSummary | null = null;
  @Input() saving = false;
  @Input() error: string | null = null;
  @Output() saveSetup = new EventEmitter<JobSearchSetupInput>();

  form: JobSearchSetupInput = defaultSetupForm();
  private hydratedFromSummary = false;

  ngOnChanges(changes: SimpleChanges) {
    if (!changes["summary"] || this.hydratedFromSummary || !this.summary) return;
    const sources = this.summary.sources.map((record) => this.sourceFromRecord(record)).filter((source) => source.title);
    const actions = (this.summary.actions ?? this.summary.blueprints).map((record) => this.actionFromRecord(record)).filter((action) => action.actionKey);
    this.form = {
      ...this.form,
      sources: sources.length > 0 ? sources : this.form.sources,
      actions: actions.length > 0 ? actions : this.form.actions,
      schedule: {
        ...this.form.schedule,
        importCadence: this.timerCadence("import", this.form.schedule.importCadence),
        reviewCadence: this.timerCadence("review", this.form.schedule.reviewCadence)
      }
    };
    this.hydratedFromSummary = true;
  }

  addSource() {
    this.form.sources = [
      ...this.form.sources,
      {
        title: "New source",
        channel: "manual",
        cadence: "manual",
        importInstructions: "Capture URL, company, role, location, job description, and source date."
      }
    ];
  }

  removeSource(index: number) {
    this.form.sources = this.form.sources.filter((_, itemIndex) => itemIndex !== index);
  }

  save() {
    this.saveSetup.emit({
      ...this.form,
      sources: this.form.sources.filter((source) => source.title.trim()),
      actions: this.form.actions.filter((action) => action.actionKey.trim()).map(({ customized: _customized, ...action }) => action)
    });
  }

  listText(values: string[] | undefined) {
    return (values ?? []).join("\n");
  }

  textList(value: string) {
    return value
      .split(/\n|,/)
      .map((item) => item.trim())
      .filter(Boolean);
  }

  visibleRecords() {
    const summary = this.summary;
    if (!summary) return [];
    return [
      summary.profile,
      ...summary.sources.slice(0, 4),
      ...summary.timers.slice(0, 2),
      summary.fitRubric,
      summary.cvStrategy,
      summary.coverLetterStrategy,
      summary.followUpStrategy,
      ...this.setupTodoRecords(summary)
    ].filter((record): record is XrmRecord => Boolean(record));
  }

  field(record: XrmRecord, key: string, fallback = "") {
    const fields = record.fields ?? {};
    const value = fields[key];
    return value === undefined || value === null || value === "" ? fallback : String(value);
  }

  listField(record: XrmRecord, key: string) {
    const value = record.fields?.[key];
    if (Array.isArray(value)) {
      return value.map((item) => String(item).trim()).filter(Boolean);
    }
    return this.textList(this.field(record, key, ""));
  }

  boolField(record: XrmRecord, key: string) {
    const value = record.fields?.[key];
    return value === true || String(value ?? "").toLowerCase() === "true";
  }

  private sourceFromRecord(record: XrmRecord): JobSearchSetupSourceInput {
    return {
      title: this.field(record, "title", record.displayName),
      channel: this.sourceChannel(this.field(record, "channel", "manual")),
      sourceUrl: this.field(record, "sourceUrl", ""),
      cadence: this.field(record, "cadence", "manual"),
      importInstructions: this.field(record, "importInstructions", ""),
      privacyNotes: this.field(record, "privacyNotes", "")
    };
  }

  private actionFromRecord(record: XrmRecord): JobSearchSetupActionInput {
    return {
      actionKey: this.field(record, "actionKey", this.field(record, "blueprintKind", record.externalKey ?? record.displayName)),
      title: this.field(record, "title", record.displayName),
      instructions: this.field(record, "instructions", this.field(record, "inputs", "")),
      requiredContext: this.listField(record, "requiredContext"),
      outputContract: this.listField(record, "outputContract"),
      writesTo: this.listField(record, "writesTo"),
      approvalPolicy: this.field(record, "approvalPolicy", this.field(record, "approvalRequired", "")),
      status: this.field(record, "status", record.status),
      customized: this.boolField(record, "customized")
    };
  }

  private sourceChannel(value: string): JobSearchSetupSourceInput["channel"] {
    const allowed = ["job_board", "career_page", "email", "referral", "manual", "browser", "csv", "api"];
    return allowed.includes(value) ? (value as JobSearchSetupSourceInput["channel"]) : "manual";
  }

  private timerCadence(kind: "import" | "review", fallback: string) {
    const timer = this.summary?.timers.find((record) => record.externalKey?.includes(kind) || record.displayName.toLowerCase().includes(kind));
    return timer ? this.field(timer, "cadence", fallback) : fallback;
  }

  private setupTodoRecords(summary: JobSearchSetupSummary): XrmRecord[] {
    const records = summary.todos.slice(0, 4).map((todo) => this.todoRecord(todo));
    return records;
  }

  private todoRecord(todo: JobSearchSetupTodo): XrmRecord {
    return {
      id: todo.key,
      externalKey: `job-search:setup:todo:${todo.key}`,
      displayName: todo.title,
      fields: {
        title: todo.title,
        status: todo.status,
        severity: todo.severity,
        owner: todo.owner,
        category: todo.category
      },
      status: todo.status,
      source: "job-search-setup",
      createdAt: "",
      updatedAt: "",
      objectType: {
        id: "setup_todo",
        slug: "setup_todo",
        label: "Setup Todo",
        pluralLabel: "Setup Todos",
        displayField: "title",
        templateKey: "job_search"
      }
    };
  }
}

function defaultSetupForm(): JobSearchSetupInput {
  return {
    sources: [],
    cvStrategy: {
      mode: "master",
      baseCvPath: "./data/job-search/cv/master.md",
      variantPolicy: "Improve the canonical/base CV for fit. Do not create additional CV versions unless explicitly approved for a specific role.",
      editorInstructions: "Draft concise CV edit suggestions against the canonical CV. Preserve factual claims and tailor summary, relevant projects, and keywords to the job description."
    },
    coverLetterStrategy: {
      mode: "high_fit_only",
      threshold: 75,
      templatePath: "./data/job-search/cover-letter-template.md",
      editorInstructions: "Draft concise letters with evidence from the CV and job description. Never invent experience."
    },
    fitRubric: {
      mode: "llm_assisted",
      threshold: 75,
      mustHave: ["Role matches target function", "Location or remote constraints work", "Core skills are represented in the CV"],
      niceToHave: ["Warm contact exists", "Product/domain interest", "Clear hiring signal"],
      exclusions: ["Requires unavailable location", "Requires seniority mismatch", "Unclear or low-quality posting"],
      instructions: "Score only from evidence. Include strengths, gaps, risks, and the next suggested action."
    },
    automationPolicy: {
      level: "suggest_only",
      approvalRequired: true,
      allowedActions: ["import_jobs", "score_fit", "draft_cv", "draft_cover_letter", "create_tasks"]
    },
    schedule: {
      importCadence: "daily 08:30",
      reviewCadence: "daily 16:00",
      timezone: "local"
    },
    notificationPolicy: {
      channels: ["in_app"],
      digestCadence: "daily",
      instructions: "Show high-fit jobs and due follow-ups in the local queue."
    },
    actions: defaultSetupActions()
  };
}

function defaultSetupActions(): JobSearchSetupActionInput[] {
  return [
    {
      actionKey: "import_jobs",
      title: "Import job alerts and postings",
      instructions: "Import only from configured sources. Preserve the original alert, URL, and raw job description. Create a raw_job_signal first, run dedupe, and promote only clear canonical jobs.",
      requiredContext: ["oxrm://setup/job-search", "job_search.sources", "source URL or Gmail/thread context"],
      outputContract: ["raw_job_signal", "job", "dedupe status"],
      writesTo: ["raw_job_signal", "job"],
      approvalPolicy: "No human approval is required for local import; approval is required before using real credentials or taking external action."
    },
    {
      actionKey: "rate_fit",
      title: "Rate JD/CV fit",
      instructions: "Score only from evidence in the job description, configured profile, and CV context. Include current fit, pushable fit, confidence, strengths, gaps, risks, reason not higher, and next local action.",
      requiredContext: ["oxrm://profile/job-search", "job.fullDescription", "base CV path or CV text", "existing job_fit history"],
      outputContract: ["currentFitRate", "pushableFitRate", "confidence", "evidence", "gaps", "reasonNotHigher", "recommendedAction"],
      writesTo: ["job_fit", "job"],
      approvalPolicy: "No approval is required to create a local fit score. Human approval is required before applying or sending documents."
    },
    {
      actionKey: "prepare_cv",
      title: "Prepare CV for an application packet",
      instructions: "Prepare local CV wording for the selected job using only factual claims present in the base CV or verified profile. Keep edits draft-only and record what changed.",
      requiredContext: ["baseCvPath", "job.fullDescription", "job_fit.evidence", "application_packet"],
      outputContract: ["cv_version", "changeSummary", "validationNotes", "application_packet.cvVersionId"],
      writesTo: ["cv_version", "application_packet"],
      approvalPolicy: "Human approval is always required before using, uploading, or sending a CV externally."
    },
    {
      actionKey: "draft_cover_letter",
      title: "Draft cover letter for an application packet",
      instructions: "Draft concise cover-letter text only when the configured policy allows it. Use evidence from the CV, fit record, and job description. Never invent experience.",
      requiredContext: ["coverLetterTemplatePath", "job.fullDescription", "job_fit.fitSummary", "selected CV"],
      outputContract: ["cover_letter.body", "cover_letter.summary", "application_packet.coverLetterId"],
      writesTo: ["cover_letter", "application_packet"],
      approvalPolicy: "Human approval is always required before sending or uploading a cover letter."
    },
    {
      actionKey: "prepare_follow_up",
      title: "Prepare follow-up from application history",
      instructions: "Read the application, communication ledger, responsible contact, last touch, and next action date. Draft one short follow-up or next-step recommendation. Do not send anything.",
      requiredContext: ["application", "communication ledger", "responsible contact", "nextActionAt"],
      outputContract: ["action_suggestion.recommendedAction", "reason", "evidence", "draftOutput", "approvalRequired"],
      writesTo: ["action_suggestion", "approval_request"],
      approvalPolicy: "Human approval is required before any message is sent or external outcome is recorded."
    },
    {
      actionKey: "summarize_ledger",
      title: "Summarize application thread and ledger",
      instructions: "Summarize the current application state from local records and confirmed external events. Separate facts from assumptions, list open commitments, and recommend the next local action.",
      requiredContext: ["application", "job", "job_fit", "application_packet", "communication ledger", "tasks"],
      outputContract: ["latestStatus", "confirmedFacts", "openQuestions", "commitments", "missingData", "recommendedAction"],
      writesTo: ["none"],
      approvalPolicy: "No approval is required for read-only summaries. Approval is required before creating or executing follow-up actions."
    }
  ];
}
