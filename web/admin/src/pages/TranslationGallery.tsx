import type { ReactNode } from "react";
import { FillButton, PendingCopy } from "../components/FillFromLocale";
import { OutdatedMark } from "../components/LocaleSwitcher";
import { plainText, wordDiff } from "../translations";
import { TranslationBadge } from "./Translations";

/*
 * Chunk 07's pieces with sample data, every state (/gallery): the worklist's badges, the
 * switcher's Outdated mark, the fill button, a pending copy, and the side-by-side source cell
 * with what changed. The screens themselves read the server: /content-manager/translations.
 */
export function TranslationSections({ Section, Demo }: {
  Section: (p: { title: string; children: ReactNode; wide?: boolean }) => ReactNode;
  Demo: (p: { label: string; children: ReactNode; wide?: boolean }) => ReactNode;
}) {
  const before = "Looking to streamline your content management? This guide walks you through integrating Strapi with Next.js.";
  const after = "Looking to streamline your content management and delivery? This comprehensive guide walks you through the seamless integration of Strapi with Next.js.";
  return (
    <Section title="Translations (chunk 07)" wide>
      <Demo label="the worklist's states">
        <span className="flex flex-wrap gap-2">
          {["missing", "not_translated", "outdated", "no_source", "up_to_date"].map((s) => <TranslationBadge key={s} state={s} />)}
        </span>
      </Demo>
      <Demo label="the switcher's mark on an outdated translation"><OutdatedMark /></Demo>
      <Demo label="Fill in from another locale: offered, and with no other locale">
        <span className="flex gap-2"><FillButton disabled={false} onClick={() => undefined} /><FillButton disabled onClick={() => undefined} /></span>
      </Demo>
      <Demo label="a component field while a fill waits for Save" wide>
        <PendingCopy from="English (en)" onUndo={() => undefined}>
          <div className="rounded border border-neutral-150 bg-neutral-0 p-3 text-sm text-neutral-600">SEO › Meta title: Not a Guide to Strapi and Next.js</div>
        </PendingCopy>
      </Demo>
      <Demo label="side by side: a source value changed since the last translation" wide>
        <div className="flex flex-col gap-1 text-neutral-800">
          <span className="text-neutral-500 line-through">{before}</span>
          <span>{wordDiff(before, after).map((s, i) => s.added ? <strong key={i} className="underline decoration-2">{s.text}</strong> : <span key={i}>{s.text}</span>)}</span>
          <span className="text-xs text-neutral-500">Changed since the last translation (12 Sep 2024)</span>
        </div>
      </Demo>
      <Demo label="side by side: rich text read as its words">
        <span>{plainText(JSON.stringify([{ type: "paragraph", children: [{ type: "text", text: "Integrating Strapi" }, { type: "text", text: "with Next.js…" }] }]), "blocks")}</span>
      </Demo>
    </Section>
  );
}
