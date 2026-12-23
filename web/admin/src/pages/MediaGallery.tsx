import { useState, type ReactNode } from "react";
import { ActionMenu, FileCard, FolderCard } from "../components/media/parts";
import { DropZone, UploadRows } from "../components/media/uploads";
import { EmptyDrop } from "../components/media/field";
import { FileTable } from "./MediaLibrary";
import { KindChips } from "../components/media/browse";
import type { FileRow, FolderRow, Kind, UploadItem } from "../media";

/* The Media Library's components with sample data, every state (chunk 08), in /gallery. The
 * addresses are sample public URLs (an image that doesn't load shows the browser's broken icon,
 * which is the "address unreachable" state). */

const SVG = "data:image/svg+xml;utf8," + encodeURIComponent(
  '<svg xmlns="http://www.w3.org/2000/svg" width="245" height="156"><rect width="245" height="156" fill="#4945ff"/><circle cx="122" cy="78" r="40" fill="#f5b83d"/></svg>');

const file = (over: Partial<FileRow>): FileRow => ({
  id: "1", name: "logo.png", alternative_text: "Contrapi logo", caption: null, width: 1024, height: 1024,
  formats: JSON.stringify({ thumbnail: { url: SVG, width: 156, height: 156, sizeInBytes: 9100 } }),
  ext: ".png", mime: "image/png", size_bytes: "123400", url: SVG, state: "ready", error: null, folder_id: 1,
  created_at: "2024-08-07T10:07:50Z", updated_at: "2024-08-07T10:07:50Z", created_by_id: "usr_editor",
  "created_by.name": "Edna Editor", kind: "image", use_count: 2, is_used: 1, ...over,
});

const FILES: FileRow[] = [
  file({ id: "1" }),
  file({ id: "2", name: "facebook.svg", ext: ".svg", mime: "image/svg+xml", width: 48, height: 48, size_bytes: "371", formats: null, alternative_text: null }),
  file({ id: "3", name: "terms.pdf", ext: ".pdf", mime: "application/pdf", width: null, height: null, size_bytes: "88000", formats: null, url: null, kind: "file", use_count: 0, is_used: 0, alternative_text: null }),
  file({ id: "4", name: "A futuristic scene showing digital content being launched into space with high-tech satellites.webp", ext: ".webp", mime: "image/webp", size_bytes: "227000" }),
  file({ id: "5", name: "launch.mp4", ext: ".mp4", mime: "video/mp4", width: null, height: null, size_bytes: "4200000", formats: null, url: null, kind: "video", use_count: 0, is_used: 0 }),
];

const FOLDERS: FolderRow[] = [
  { id: "1", name: "logos", parent_id: null, path: "/1", child_count: 1, file_count: 16, created_by_id: "usr_tester" },
  { id: "4", name: "old", parent_id: 1, path: "/1/4", child_count: 0, file_count: 1, created_by_id: "usr_tester" },
];

const up = (over: Partial<UploadItem>): UploadItem => ({
  id: Math.random().toString(36), name: "Team photo.jpg", size: 412000, folderId: null, replaceOf: null,
  phase: "queued", progress: 0, error: null, fileId: null, url: null, ...over,
});

export function MediaSections({ Section, Demo }: {
  Section: (p: { title: string; children: ReactNode; wide?: boolean }) => ReactNode;
  Demo: (p: { label: string; children: ReactNode; wide?: boolean }) => ReactNode;
}) {
  const [sel, setSel] = useState<Set<string>>(new Set(["1"]));
  const [kinds, setKinds] = useState<Kind[]>(["image"]);
  const menu = [{ label: "Edit details", onSelect: () => {} }, { label: "Copy link", onSelect: () => {} }, { label: "Delete", danger: true, onSelect: () => {} }];
  return (
    <>
      <Section title="Media Library: cards (chunk 08)">
        {FILES.map((f) => (
          <Demo key={f.id} label={f.mime === "image/svg+xml" ? "SVG, no alternative text" : f.kind === "file" ? "PDF, unused" : f.kind === "video" ? "video, unused" : f.name!.length > 40 ? "long name" : "image, selected"}>
            <div className="w-44">
              <FileCard file={f} selected={sel.has(f.id)} onSelect={(on) => setSel((s) => { const n = new Set(s); if (on) n.add(f.id); else n.delete(f.id); return n; })}
                onOpen={() => {}} menu={<ActionMenu label="Actions" entries={menu} />} />
            </div>
          </Demo>
        ))}
        <Demo label="folders"><div className="flex flex-col gap-2">{FOLDERS.map((f) => <FolderCard key={f.id} folder={f} onOpen={() => {}} />)}</div></Demo>
        <Demo label="folder, a drop target"><FolderCard folder={FOLDERS[0]!} onOpen={() => {}} dropping /></Demo>
        <Demo label="type chips"><KindChips value={kinds} onChange={setKinds} /></Demo>
      </Section>
      <Section title="Media Library: list view" wide>
        <Demo label="table" wide><FileTable files={FILES} folders={[]} sel={sel} details="1" onSelect={() => {}} onOpen={() => {}} menu={() => menu} /></Demo>
      </Section>
      <Section title="Uploads">
        <Demo label="drop zone"><DropZone onFiles={() => {}} hint="Images, videos, audio, PDFs and documents · up to 20 MB each" /></Demo>
        <Demo label="on their way">
          <UploadRows items={[up({ phase: "confirming", progress: 1 }), up({ name: "Office.png", phase: "uploading", progress: 0.45, size: 2100000 }), up({ name: "notes.pdf" })]} />
        </Demo>
        <Demo label="finished, with failures">
          <UploadRows items={[up({ phase: "done" }), up({ name: "film.mp4", phase: "failed", error: "film.mp4 is larger than 20 MB" }), up({ name: "fake.png", phase: "failed", error: "This type of file isn't accepted" }), up({ name: "old.jpg", phase: "cancelled", error: "Cancelled" })]} />
        </Demo>
      </Section>
      <Section title="Media fields">
        <Demo label="single, empty"><EmptyDrop kinds={["image"]} multiple={false} onPick={() => {}} onFiles={() => {}} /></Demo>
        <Demo label="single, required, refused"><EmptyDrop kinds={["image"]} multiple={false} error onPick={() => {}} onFiles={() => {}} /><span className="text-xs text-red-600">Image is required</span></Demo>
        <Demo label="multiple, empty"><EmptyDrop kinds={["image", "file", "video"]} multiple onPick={() => {}} onFiles={() => {}} /></Demo>
        <Demo label="read only"><EmptyDrop kinds={["image"]} multiple={false} disabled onPick={() => {}} onFiles={() => {}} /></Demo>
      </Section>
    </>
  );
}
