import type { ReactNode } from "react";
import { EmptyBox, LocaleChip, Section as WorkSection, WorkTable } from "../components/Worklist";
import { StatusBadge } from "../components/ui";
import { ReviewPanel, StageDot, StageLabel, StageSelect, type ReviewOptions, type Stage } from "../review";

/*
 * Chunk 12's pieces with sample data, every state (/gallery): stage badges, the stage select,
 * the edit view's Review Workflows panel (editor, author out of their hands, wrong language,
 * one-stage workflow, unsaved entry, refused move), the queue's chips and empty states, Home's
 * "Assigned to you". The screens read the server; nothing here writes (the panel's controls are
 * shown disabled, or call the server only when used).
 * Spec: agents/chunks/12-review-workflows/mockups/*.html (approved).
 */
const STAGES: Stage[] = [
  { id: "1", name: "To do", color: "#4945FF", position: 1 },
  { id: "2", name: "In progress", color: "#EE5E52", position: 2 },
  { id: "3", name: "Ready to review", color: "#9736E8", position: 3 },
  { id: "4", name: "Reviewed", color: "#328048", position: 4 },
];
const base: ReviewOptions = {
  has_workflow: true, workflow_name: "Default", stage_id: 3, stage_name: "Ready to review", stage_color: "#9736E8",
  allowed_stage_ids: [1, 2, 4], hint: null, required_stage_name: "Reviewed", ready_to_publish: false,
  assignee_id: "usr_reviewer", assignee_name: "Rita Reviewer", may_assign: true,
  stage_changed_at: new Date(Date.now() - 2 * 86400000).toISOString(), stage_changed_by_name: "Arthur Author",
};
const entry = { type: "article", document_id: "gallery-sample", locale: "en" };

export function ReviewSections({ Section, Demo }: {
  Section: (p: { title: string; children: ReactNode; wide?: boolean }) => ReactNode;
  Demo: (p: { label: string; children: ReactNode; wide?: boolean }) => ReactNode;
}) {
  const none = () => undefined;
  return (
    <Section title="Review workflows (chunk 12)" wide>
      <Demo label="stage badges">
        <div className="flex flex-col gap-1">
          {STAGES.map((s) => <StageLabel key={s.id} name={s.name} color={s.color} />)}
          <StageLabel name={null} color={null} />
          <span className="w-32"><StageLabel name="A very long stage name a workflow could have" color="#4945FF" /></span>
        </div>
      </Demo>
      <Demo label="stage select (editor: any other stage)">
        <div className="w-64"><StageSelect stages={STAGES} currentId="3" allowed={["1", "2", "4"]} disabled={false} onPick={none} /></div>
      </Demo>
      <Demo label="panel: editor, Ready to review">
        <div className="w-72"><ReviewPanel entry={entry} opts={base} error={null} stages={STAGES} onChanged={none} /></div>
      </Demo>
      <Demo label="panel: author, out of their hands">
        <div className="w-72"><ReviewPanel entry={entry} opts={{ ...base, allowed_stage_ids: [], hint: 'You may not move entries out of "Ready to review"', may_assign: false }} error={null} stages={STAGES} onChanged={none} /></div>
      </Demo>
      <Demo label="panel: translator, not their language">
        <div className="w-72"><ReviewPanel entry={entry} opts={{ ...base, stage_id: 1, stage_name: "To do", stage_color: "#4945FF", allowed_stage_ids: [], hint: "You may not change the review stage of entries in English (en)", may_assign: false, assignee_id: null, assignee_name: null, stage_changed_at: null }} error={null} stages={STAGES} onChanged={none} /></div>
      </Demo>
      <Demo label="panel: one-stage workflow">
        <div className="w-72"><ReviewPanel entry={entry} opts={{ ...base, stage_id: 9, stage_name: "Translate", stage_color: "#4945FF", allowed_stage_ids: [], hint: "This workflow has only one stage. Add stages to move entries between them.", stage_changed_at: null, assignee_id: null, assignee_name: null }} error={null} stages={[{ id: "9", name: "Translate", color: "#4945FF", position: 1 }]} onChanged={none} /></div>
      </Demo>
      <Demo label="panel: entry not saved yet">
        <div className="w-72"><ReviewPanel entry={null} opts={null} error={null} stages={[]} onChanged={none} /></div>
      </Demo>
      <Demo label="panel: loading / couldn't load">
        <div className="flex w-72 flex-col gap-2">
          <ReviewPanel entry={entry} opts={null} error={null} stages={STAGES} onChanged={none} />
          <ReviewPanel entry={entry} opts={null} error="This entry no longer exists" stages={STAGES} onChanged={none} />
        </div>
      </Demo>
      <Demo label="queue chips (In review)" wide>
        <div className="flex flex-wrap gap-2">
          <span className="rounded-full border border-neutral-200 px-3 py-1 text-sm">All (3)</span>
          {STAGES.slice(0, 3).map((s) => (
            <span key={s.id} className="flex items-center gap-1.5 rounded-full border border-neutral-200 px-3 py-1 text-sm"><StageDot color={s.color} /> {s.name} (1)</span>
          ))}
          <span className="rounded-full border border-neutral-500 bg-neutral-150 px-3 py-1 text-sm font-semibold">Assigned to me (1)</span>
        </div>
      </Demo>
      <Demo label="queue empty (In review)">
        <EmptyBox title="Nothing is in review" text="Entries appear here when they are saved in a content type with a review workflow." />
      </Demo>
      <Demo label="Home: Assigned to you" wide>
        <WorkSection title="Assigned to you" count={1} link={{ to: "/gallery", label: "See all" }}>
          <WorkTable headers={[{ label: "Entry" }, { label: "Content type" }, { label: "Locale" }, { label: "Status" }, { label: "Review stage" }, { label: "In stage" }]}>
            <tr>
              <td className="px-3 py-2">(Draft) 5 Reasons Why Your Content Needs to Go Orbital</td><td className="px-3 py-2">Articles</td>
              <td className="px-3 py-2"><LocaleChip code="en" /></td><td className="px-3 py-2"><StatusBadge status="draft" /></td>
              <td className="px-3 py-2"><StageLabel name="Ready to review" color="#9736E8" /></td>
              <td className="px-3 py-2 text-sm text-neutral-600">In this stage 2 days · moved by Arthur Author</td>
            </tr>
          </WorkTable>
        </WorkSection>
      </Demo>
      <Demo label="Home: nothing assigned">
        <WorkSection title="Assigned to you"><EmptyBox text="Nothing is assigned to you." /></WorkSection>
      </Demo>
    </Section>
  );
}
