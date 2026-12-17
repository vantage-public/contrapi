import { Link, useNavigate } from "react-router";
import { observer, useCollection, useWindow } from "@vantage-ui/client/react";
import { COLLECTION_TYPES, createPath, findType } from "../contentTypes";
import { useDb } from "../db";
import { useLocales } from "../locales";
import { shortDate } from "../format";
import { STATE_CLASS, STATE_LABEL, TODO_STATES, type TranslationState } from "../translations";
import {
  firstName, has, hasKnownRole, mayCreate, mayPublish, publishLocales, roleLine, translatorLocales,
  usePerson, usePersonError, useEntryActions, type Person,
} from "../person";
import { NoPermissions } from "../components/NoPermissions";
import {
  EmptyBox, LoadError, LocaleChip, Section, WorkTable, edited, entryHref, rowKey, typeLabel, type QueueRow,
} from "../components/Worklist";
import { StatusBadge } from "../components/ui";
import { relativeDate } from "../format";
import { StageLabel, useReviewTypes } from "../review";
import { PublishRowButton } from "./ReviewQueue";

/*
 * Home (`/`, the page every person lands on after signing in; ours, chunk 09): "Hello Arthur",
 * the person's roles as a list, and sections by role, each once for several roles, in this order:
 * Your drafts (author), Waiting to be published (who may publish somewhere), Translations to do
 * (translator), Recently edited (author, editor, super admin, translator). Rows come from the
 * server (entry_queue, translation_todo), live; each section loads and fails on its own.
 * Spec: agents/chunks/09-editorial-roles/notes/worklists.md, mockups/home.html (approved).
 */
export const Home = observer(() => {
  const person = usePerson();
  const personError = usePersonError();
  if (personError) return <div className="p-8"><LoadError what="who you are" error={personError} /></div>;
  if (!person) return <p className="p-8 text-neutral-600">Loading…</p>;
  if (!hasKnownRole(person)) return <NoPermissions kind="noRole" />;
  const author = has(person, "author");
  const translator = has(person, "translator");
  const noLanguages = translator && person.locales.length === 0 && !author && !has(person, "editor") && !has(person, "super_admin");
  const recent = author || has(person, "editor") || has(person, "super_admin") || translator;
  // Editors and super admins see the queue and their recent edits side by side (wide screens).
  const pair = !author && !translator && mayPublish(person) && recent;
  return (
    <div className="min-w-0 flex-1 overflow-auto">
      <div className="mx-auto flex max-w-6xl flex-col gap-8 px-8 py-8">
        <header>
          <h1 className="text-2xl font-semibold text-neutral-800">Hello {firstName(person)}</h1>
          <p className="mt-1 text-neutral-600">{roleLine(person)}</p>
        </header>
        {noLanguages ? (
          <div role="status" className="rounded border-2 border-neutral-800 bg-neutral-0 px-4 py-3 text-neutral-800">
            <strong>You have no languages assigned.</strong> You can read every entry, but change none. Ask an administrator to give you your languages.
          </div>
        ) : (
          <>
            {/* Chunk 12: someone asking you comes first (Strapi's "Assigned to me", placed first). */}
            <AssignedToYou person={person} />
            {author && <YourDrafts person={person} />}
            {pair ? (
              <div className="grid gap-8 xl:grid-cols-2">
                <Waiting person={person} compact />
                <RecentlyEdited person={person} compact />
              </div>
            ) : (
              <>
                {mayPublish(person) && <Waiting person={person} />}
                {translator && person.locales.length > 0 && <TranslationsToDo person={person} />}
                {recent && <RecentlyEdited person={person} />}
              </>
            )}
          </>
        )}
      </div>
    </div>
  );
});

const td = "px-3 py-2 align-top";

const QueueLine = observer(({ r, me, columns, action }: {
  r: QueueRow; me: string | null; columns: ("type" | "locale" | "status" | "stage" | "since" | "edited" | "by")[]; action?: React.ReactNode;
}) => {
  const navigate = useNavigate();
  const href = entryHref(r);
  return (
    <tr className="cursor-pointer border-b border-neutral-150 last:border-0 hover:bg-neutral-100" onClick={() => navigate(href)}>
      <td className={td}>
        <Link to={href} onClick={(e) => e.stopPropagation()} className="text-neutral-800 hover:underline">{r.title || "Untitled"}</Link>
        {columns.includes("by") && (
          <div className="text-xs text-neutral-500">{typeLabel(r)}{r.created_by_name ? ` · by ${r.created_by_name}` : ""}</div>
        )}
      </td>
      {columns.includes("type") && <td className={td}>{typeLabel(r)}</td>}
      {columns.includes("locale") && <td className={td}><LocaleChip code={r.locale} /></td>}
      {columns.includes("status") && <td className={td}>{r.has_draft_and_publish ? <StatusBadge status={r.status} /> : <span className="text-neutral-500">-</span>}</td>}
      {columns.includes("stage") && <td className={td}><StageLabel name={r.review_stage_name} color={r.review_stage_color} /></td>}
      {columns.includes("since") && (
        <td className={`${td} text-sm text-neutral-600`}>
          {r.stage_changed_at ? `In this stage ${relativeDate(r.stage_changed_at).replace(/ ago$/, "")}${r.stage_changed_by_name ? ` · moved by ${r.stage_changed_by_name}` : ""}` : "Never moved"}
        </td>
      )}
      {columns.includes("edited") && <td className={`${td} whitespace-nowrap`}>{edited(r, me)}</td>}
      {action !== undefined && <td className={`${td} text-right`} onClick={(e) => e.stopPropagation()}>{action}</td>}
    </tr>
  );
});

/** Chunk 12: is any type in a review workflow (the stage columns show only then). */
const useWorkflows = () => Object.keys(useReviewTypes()).length > 0;

/**
 * 0. Assigned to you (chunk 12): entries assigned to this person, any status, newest stage move
 * first, top 5; "See all" opens To publish › In review with "Assigned to me" on. Shown once any
 * type has a review workflow. Spec: notes/lists-home-queue.md, mockups/home-assigned.html.
 */
const AssignedToYou = observer(({ person }: { person: Person }) => {
  const workflows = useWorkflows();
  return workflows ? <AssignedSection person={person} /> : null;
});

const AssignedSection = observer(({ person }: { person: Person }) => {
  const db = useDb();
  const page = useWindow(db.entry_queue.where({ assignee_id: person.id ?? "-" }).sort("stage_changed_at", "desc"), 0, 5);
  const rows = page.items.filter(Boolean) as unknown as QueueRow[];
  const count = page.lengthExact ? page.length : null;
  return (
    <Section title="Assigned to you" count={rows.length > 0 ? count : undefined}
      link={rows.length > 0 ? { to: "/content-manager/review?tab=review&assigned=me", label: "See all" } : undefined}>
      {page.error ? <LoadError what="the entries assigned to you" error={page.error} />
        : !page.settled && rows.length === 0 ? <p className="text-neutral-600">Loading…</p>
        : rows.length === 0 ? <EmptyBox text="Nothing is assigned to you." />
        : (
          <WorkTable headers={[{ label: "Entry" }, { label: "Content type" }, { label: "Locale" }, { label: "Status" }, { label: "Review stage" }, { label: "In stage" }]}>
            {rows.map((r) => <QueueLine key={r.id} r={r} me={person.id} columns={["type", "locale", "status", "stage", "since"]} />)}
          </WorkTable>
        )}
    </Section>
  );
});

/** 1. Your drafts: the author's own Draft and Modified entries, any language. */
const YourDrafts = observer(({ person }: { person: Person }) => {
  const db = useDb();
  const { defaultCode } = useLocales();
  const workflows = useWorkflows();
  const coll = db.entry_queue.where({ created_by_id: person.id ?? "-", status: ["draft", "modified"] }).sort("content_updated_at", "desc");
  const { items, loadState, error } = useCollection(coll);
  const rows = items as unknown as QueueRow[];
  const article = COLLECTION_TYPES.find((t) => t.key === "article");
  return (
    <Section title="Your drafts" count={loadState === "loading" ? null : rows.length}
      note={rows.length > 0 ? "Draft and Modified entries you created. They wait for an editor or reviewer to publish them." : undefined}>
      {error ? <LoadError what="your drafts" error={error} />
        : loadState === "loading" && rows.length === 0 ? <p className="text-neutral-600">Loading…</p>
        : rows.length === 0 ? (
          <EmptyBox title="No drafts" text="Entries you create and haven't had published show here.">
            {mayCreate(person) && article && (
              <Link to={createPath(article, defaultCode)} className="rounded border border-neutral-200 px-3 py-1 text-sm font-semibold text-neutral-800 hover:border-neutral-500">Create an article</Link>
            )}
          </EmptyBox>
        ) : (
          <WorkTable headers={[{ label: "Entry" }, { label: "Content type" }, { label: "Locale" }, { label: "Status" }, ...(workflows ? [{ label: "Review stage" }] : []), { label: "Last edited" }]}>
            {rows.map((r) => <QueueLine key={r.id} r={r} me={person.id} columns={["type", "locale", "status", ...(workflows ? ["stage" as const] : []), "edited"]} />)}
          </WorkTable>
        )}
    </Section>
  );
});

/** The To publish queue's rows for this person: draft & publish entries, Draft or Modified, in the
 *  languages they may publish in, oldest edit first (Q12). Shared with the queue page.
 *  Chunk 12: only entries that may be published now (no workflow, or at its required stage). */
export function queueWhere(person: Person | null, extra: Record<string, unknown> = {}) {
  const langs = publishLocales(person);
  return { has_draft_and_publish: true, status: ["draft", "modified"], ready_to_publish: true, ...(langs === null ? {} : { locale: langs }), ...extra };
}

/** Chunk 12: the In review tab's rows: Draft or Modified entries of types in a workflow, not at
 *  its required stage yet, that this person reads (the rule narrows an author to their own). */
export function inReviewWhere(extra: Record<string, unknown> = {}) {
  return { has_draft_and_publish: true, status: ["draft", "modified"], ready_to_publish: false, ...extra };
}

/** "French (fr)" or "French (fr), Spanish (es)": the person's languages, for the limited views. */
export function useLanguageNames(codes: string[]) {
  const { name } = useLocales();
  return codes.map((c) => name(c)).join(", ");
}

/** 2. Waiting to be published: the top 5 of the To publish queue. */
const Waiting = observer(({ person, compact }: { person: Person; compact?: boolean }) => {
  const db = useDb();
  const workflows = useWorkflows();
  const langs = publishLocales(person);
  const langNames = useLanguageNames(langs ?? []);
  const base = db.entry_queue.where(queueWhere(person));
  const page = useWindow(base.sort("content_updated_at", "asc"), 0, 5);
  const { error } = page;
  const loadState = page.settled ? "complete" : "loading";
  // The window says how many there are (the server's total): no second count query.
  const count = page.lengthExact ? page.length : null;
  const rows = page.items.filter(Boolean) as unknown as QueueRow[];
  const actions = useEntryActions(rows.map(rowKey));
  // A reviewer publishes from here; others open the entry.
  const publishHere = has(person, "reviewer") && !has(person, "editor") && !has(person, "super_admin");
  const empty = langs === null ? "Nothing waiting to be published." : `No ${langNames.replace(/ \(.*?\)/g, "")} entries are waiting to be published.`;
  return (
    <Section title="Waiting to be published" count={count}
      link={{ to: "/content-manager/review", label: publishHere || !compact ? "Open the queue" : "See all" }}>
      {error ? <LoadError what="the entries waiting to be published" error={error} />
        : loadState === "loading" && rows.length === 0 ? <p className="text-neutral-600">Loading…</p>
        : rows.length === 0 ? <EmptyBox text={empty} />
        : compact ? (
          <WorkTable minWidth="24rem" headers={[{ label: "Entry" }, { label: "Locale" }, { label: "Status" }, { label: "Last edited" }]}>
            {rows.map((r) => <QueueLine key={r.id} r={r} me={person.id} columns={["by", "locale", "status", "edited"]} />)}
          </WorkTable>
        ) : (
          <WorkTable headers={[{ label: "Entry" }, { label: "Content type" }, { label: "Locale" }, { label: "Status" }, ...(workflows ? [{ label: "Review stage" }] : []), { label: "Last edited" }, ...(publishHere ? [{ label: "" }] : [])]}>
            {rows.map((r) => (
              <QueueLine key={r.id} r={r} me={person.id} columns={["type", "locale", "status", ...(workflows ? ["stage" as const] : []), "edited"]}
                action={publishHere ? (actions?.[rowKey(r)]?.includes("publish_entries") ? <PublishRowButton r={r} /> : null) : undefined} />
            ))}
          </WorkTable>
        )}
      {langs !== null && has(person, "translator") && !has(person, "editor") && !has(person, "reviewer") && (
        <p className="mt-2 text-sm text-neutral-600">
          {langNames} only: you publish as a translator.{has(person, "author") ? " Your drafts in other languages are published by an editor or reviewer." : ""}
        </p>
      )}
    </Section>
  );
});

/** 3. Translations to do: 07's worklist in the translator's languages, top 5. */
const TranslationsToDo = observer(({ person }: { person: Person }) => {
  const db = useDb();
  const { defaultCode, name } = useLocales();
  const navigate = useNavigate();
  // One language: the same description as the menu's Translations pill, so one count serves both.
  const mine = translatorLocales(person);
  const base = db.translation_todo.where({ locale: mine.length === 1 ? mine[0] : mine, state: [...TODO_STATES] });
  const page = useWindow(base.sort("source_updated_at", "desc"), 0, 5);
  const { error } = page;
  const loadState = page.settled ? "complete" : "loading";
  const count = page.lengthExact ? page.length : null;
  const rows = page.items.filter((r) => r !== undefined);
  const source = name(defaultCode).replace(/ \(.*\)$/, "");
  return (
    <Section title="Translations to do" count={count} link={{ to: "/content-manager/translations", label: "See all" }}>
      {error ? <LoadError what="the translations to do" error={error} />
        : loadState === "loading" && rows.length === 0 ? <p className="text-neutral-600">Loading…</p>
        : rows.length === 0 ? <EmptyBox text="Every entry is translated in your languages." />
        : (
          <WorkTable headers={[{ label: `Entry (${source})` }, { label: "Content type" }, ...(person.locales.length > 1 ? [{ label: "Locale" }] : []), { label: "Translation" }, { label: `${source} changed` }]}>
            {rows.map((r) => {
              const t = findType(r.type ?? undefined);
              const href = t && r.document_id ? `/content-manager/translations?locale=${r.locale}` : "/";
              const state = String(r.state) as TranslationState;
              return (
                <tr key={r.id} className="cursor-pointer border-b border-neutral-150 last:border-0 hover:bg-neutral-100" onClick={() => navigate(href)}>
                  <td className={td}>{r.title || "Untitled"}</td>
                  <td className={td}>{t?.displayName ?? r.type}</td>
                  {person.locales.length > 1 && <td className={td}><LocaleChip code={r.locale} /></td>}
                  <td className={td}><span className={`inline-block rounded border px-2 py-0.5 text-xs font-semibold ${STATE_CLASS[state] ?? ""}`}>{STATE_LABEL[state] ?? state}</span></td>
                  <td className={`${td} whitespace-nowrap`}>{shortDate(r.source_updated_at)}</td>
                </tr>
              );
            })}
          </WorkTable>
        )}
    </Section>
  );
});

/** 4. Recently edited: the entries this person changed last, newest first, top 10. */
const RecentlyEdited = observer(({ person, compact }: { person: Person; compact?: boolean }) => {
  const db = useDb();
  const workflows = useWorkflows();
  const coll = db.entry_queue.where({ updated_by_id: person.id ?? "-" }).sort("content_updated_at", "desc");
  const page = useWindow(coll, 0, 10);
  const { error } = page;
  const loadState = page.settled ? "complete" : "loading";
  const rows = page.items.filter(Boolean) as unknown as QueueRow[];
  return (
    <Section title="Recently edited"
      note={!compact && rows.length > 0 ? "The 10 entries you changed last, newest first. Types without draft & publish have no status." : undefined}>
      {error ? <LoadError what="your recent edits" error={error} />
        : loadState === "loading" && rows.length === 0 ? <p className="text-neutral-600">Loading…</p>
        : rows.length === 0 ? <EmptyBox text="Nothing edited yet." />
        : compact ? (
          <WorkTable minWidth="20rem" headers={[{ label: "Entry" }, { label: "Locale" }, { label: "Last edited" }]}>
            {rows.map((r) => <QueueLine key={r.id} r={r} me={person.id} columns={["by", "locale", "edited"]} />)}
          </WorkTable>
        ) : (
          <WorkTable headers={[{ label: "Entry" }, { label: "Content type" }, { label: "Locale" }, { label: "Status" }, ...(workflows ? [{ label: "Review stage" }] : []), { label: "Last edited" }]}>
            {rows.map((r) => <QueueLine key={r.id} r={r} me={person.id} columns={["type", "locale", "status", ...(workflows ? ["stage" as const] : []), "edited"]} />)}
          </WorkTable>
        )}
    </Section>
  );
});
