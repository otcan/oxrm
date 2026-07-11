import { CommonModule } from "@angular/common";
import { ChangeDetectionStrategy, Component } from "@angular/core";

@Component({
  selector: "oc-career-agreement-page",
  standalone: true,
  imports: [CommonModule],
  template: `
    <section class="agreement-page">
      <article class="agreement-hero">
        <div>
          <span>Version 2026-07-11</span>
          <h2>Career Automation Service Agreement</h2>
          <p>
            This is the consent and operating agreement for people using oXRM career automation.
            It makes the serious parts explicit: account access, operator visibility, AI mistakes,
            platform rules, external-action risk, WhatsApp approvals, and trial/payment terms.
          </p>
        </div>
        <aside>
          <strong>Legal review needed</strong>
          <span>This is a practical template for onboarding. Have counsel review before using it as a binding customer agreement.</span>
        </aside>
      </article>

      <section class="agreement-grid">
        <article class="panel agreement-panel">
          <header>
            <div>
              <h2>Required Setup</h2>
              <p>Users must complete account and channel setup themselves.</p>
            </div>
          </header>
          <ul>
            <li>Log into Gmail, Outlook, LinkedIn, job boards, company career sites, and applicant tracking systems directly.</li>
            <li>Use WhatsApp, or another agreed written channel, for service coordination and approvals.</li>
            <li>Provide current CVs, job preferences, exclusions, location constraints, and application priorities.</li>
            <li>Do not send passwords in chat, email, WhatsApp, or shared documents.</li>
          </ul>
        </article>

        <article class="panel agreement-panel high-risk">
          <header>
            <div>
              <h2>Data Access By Design</h2>
              <p>The operator may see sensitive career and account data.</p>
            </div>
          </header>
          <ul>
            <li>Email threads, attachments, recruiter messages, and calendar details.</li>
            <li>LinkedIn profile context, messages, searches, jobs, and connection context.</li>
            <li>WhatsApp approvals, support messages, CVs, cover letters, job preferences, and application history.</li>
            <li>AI prompts, outputs, drafts, logs, tasks, approvals, and error reports.</li>
          </ul>
        </article>

        <article class="panel agreement-panel high-risk">
          <header>
            <div>
              <h2>AI And Automation Risk</h2>
              <p>ChatGPT and browser automation can make mistakes.</p>
            </div>
          </header>
          <ul>
            <li>AI may misunderstand instructions, hallucinate facts, omit context, or produce inappropriate wording.</li>
            <li>Users must review important outputs before relying on them.</li>
            <li>Users should not give instructions unless they are comfortable with the possible effect.</li>
            <li>oXRM does not provide legal, tax, immigration, employment, or financial advice.</li>
          </ul>
        </article>

        <article class="panel agreement-panel high-risk">
          <header>
            <div>
              <h2>External Actions</h2>
              <p>Draft-first and approval-based workflows reduce risk, but cannot remove it.</p>
            </div>
          </header>
          <ul>
            <li>External actions include applying, uploading documents, sending messages, changing profiles, scheduling, or withdrawing.</li>
            <li>Accidental actions may still happen because of ambiguous instructions, AI error, operator mistake, bugs, or website changes.</li>
            <li>Users should approve with clear wording: <code>APPROVE: send this message to [recipient] on [channel].</code></li>
            <li>Broad instructions like "apply for me" or "send it" may be interpreted as approval unless stricter rules are agreed.</li>
          </ul>
        </article>

        <article class="panel agreement-panel">
          <header>
            <div>
              <h2>Platform Terms</h2>
              <p>Third-party sites have their own rules and risks.</p>
            </div>
          </header>
          <ul>
            <li>Gmail, LinkedIn, WhatsApp, job boards, and ATS websites may restrict automation, scraping, account sharing, or messaging tools.</li>
            <li>Users are responsible for reviewing and complying with the terms for their own accounts.</li>
            <li>The operator may pause or change workflows that appear risky, prohibited, unstable, or likely to harm the user's account.</li>
          </ul>
        </article>

        <article class="panel agreement-panel">
          <header>
            <div>
              <h2>Trial And Payment</h2>
              <p>The default commercial structure is a short free trial, then paid service by written agreement.</p>
            </div>
          </header>
          <ul>
            <li>The first 7 calendar days are free unless a different written order applies.</li>
            <li>Paid service starts only after the user agrees to continue.</li>
            <li>Price, billing period, included work, and payment method must be confirmed in writing before paid work starts.</li>
            <li>Special discounts, pilots, success fees, or deferred payment terms must be written down.</li>
          </ul>
        </article>
      </section>

      <article class="panel agreement-acknowledgements">
        <header>
          <div>
            <h2>Required Acknowledgements</h2>
            <p>Collect affirmative consent for each item before onboarding a live user.</p>
          </div>
        </header>
        <div class="ack-list">
          <label><input type="checkbox" disabled> I understand that oXRM and authorized operators may access my career, communication, and account data by design.</label>
          <label><input type="checkbox" disabled> I understand that AI systems, including ChatGPT, can make mistakes.</label>
          <label><input type="checkbox" disabled> I understand that accidental or unintended external actions may occur despite safeguards.</label>
          <label><input type="checkbox" disabled> I understand that LinkedIn, Gmail, WhatsApp, job boards, and applicant tracking systems have their own terms and platform risks.</label>
          <label><input type="checkbox" disabled> I agree to review important drafts and approve external actions clearly.</label>
          <label><input type="checkbox" disabled> I understand that the first 7 calendar days are free unless a different written order applies, and paid work starts only after I agree to continue.</label>
          <label><input type="checkbox" disabled> I understand that oXRM does not guarantee interviews, job offers, replies, salaries, or application success.</label>
        </div>
      </article>

      <article class="panel agreement-signature">
        <header>
          <div>
            <h2>Signature Fields</h2>
            <p>Use the markdown document for the full signable version.</p>
          </div>
        </header>
        <div class="signature-grid">
          <span>User name</span>
          <span>Email / WhatsApp</span>
          <span>Date</span>
          <span>Signature</span>
          <span>Service provider / operator</span>
          <span>Provider date</span>
        </div>
      </article>
    </section>
  `,
  changeDetection: ChangeDetectionStrategy.OnPush
})
export class CareerAgreementPageComponent {}

