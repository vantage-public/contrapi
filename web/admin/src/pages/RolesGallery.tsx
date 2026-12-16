import type { ReactNode } from "react";
import { NoPermissions } from "../components/NoPermissions";
import { EmptyBox, LoadError, LocaleChip, Section as WorkSection, WorkTable } from "../components/Worklist";
import { StatusBadge } from "../components/ui";
import { roleLine, type Person } from "../person";

/*
 * Chunk 09's pieces with sample data, every state (/gallery): the line under Home's greeting for
 * each kind of person, a worklist section filled, empty and failed, the read-only banner and the
 * two 403 states. The screens themselves read the server: / and /content-manager/review.
 */
const person = (roles: string[], locales: string[] = []): Person => ({ id: "u", name: "Theo Writer", roles, locales });

export function RolesSections({ Section, Demo }: {
  Section: (p: { title: string; children: ReactNode; wide?: boolean }) => ReactNode;
  Demo: (p: { label: string; children: ReactNode; wide?: boolean }) => ReactNode;
}) {
  return (
    <Section title="Editorial roles (chunk 09)" wide>
      <Demo label="roles under the greeting">
        <ul className="text-neutral-600">
          {[person(["author"]), person(["editor"]), person(["reviewer"]), person(["translator"], ["fr"]),
            person(["author", "translator"], ["fr"]), person(["translator"]), person(["editor"], ["en"]), person([])]
            .map((p) => <li key={p.roles.join() + p.locales.join()}>{roleLine(p)}</li>)}
        </ul>
      </Demo>
      <Demo label="a worklist section, filled" wide>
        <WorkSection title="Your drafts" count={1} note="Draft and Modified entries you created. They wait for an editor or reviewer to publish them.">
          <WorkTable headers={[{ label: "Entry" }, { label: "Content type" }, { label: "Locale" }, { label: "Status" }, { label: "Last edited" }]}>
            <tr className="border-b border-neutral-150"><td className="px-3 py-2">(Draft) 5 Reasons Why Your Content Needs to Go Orbital — a long title that wraps onto a second line in a narrow window</td><td className="px-3 py-2">Articles</td><td className="px-3 py-2"><LocaleChip code="en" /></td><td className="px-3 py-2"><StatusBadge status="draft" /></td><td className="px-3 py-2">17 Feb 2026 · by you</td></tr>
            <tr><td className="px-3 py-2">Pricing</td><td className="px-3 py-2">Pages</td><td className="px-3 py-2"><LocaleChip code="fr" /></td><td className="px-3 py-2"><StatusBadge status="modified" /></td><td className="px-3 py-2">2 hours ago · Fran Translator</td></tr>
          </WorkTable>
        </WorkSection>
      </Demo>
      <Demo label="empty">
        <WorkSection title="Waiting to be published" count={0}><EmptyBox text="No French entries are waiting to be published." /></WorkSection>
      </Demo>
      <Demo label="couldn't load">
        <WorkSection title="Your drafts"><LoadError what="your drafts" error="the connection to the server was lost" /></WorkSection>
      </Demo>
      <Demo label="queue empty">
        <EmptyBox title="Nothing is waiting to be published" text="Every draft and change is published. New ones appear here as people save them." />
      </Demo>
      <Demo label="read-only form banner">
        <p role="status" className="rounded border border-neutral-200 bg-neutral-100 px-4 py-2 text-neutral-800">Reviewers publish entries; they don't change them</p>
      </Demo>
      <Demo label="translator without languages">
        <div className="rounded border-2 border-neutral-800 bg-neutral-0 px-4 py-3 text-neutral-800">
          <strong>You have no languages assigned.</strong> You can read every entry, but change none. Ask an administrator to give you your languages.
        </div>
      </Demo>
      <Demo label="403: not yours, or deleted" wide><NoPermissions kind="notFound" backTo="/content-manager/collection-types/article" /></Demo>
      <Demo label="403: no role yet" wide><NoPermissions kind="noRole" /></Demo>
    </Section>
  );
}
