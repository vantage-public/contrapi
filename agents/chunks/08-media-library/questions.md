# 08 Media Library: questions

The Strapi admin at http://localhost:1337/admin currently asks to register a Super Admin (the
reference moved to Postgres), so no question below can be shown on Strapi's live screen yet;
each names the mockup or source to show instead.

## Open

- Q1 (Storage; notes/storage.md): Vantage can serve a file to a browser only from a database
  column (media routes) or from a public bucket address; it can't serve a private bucket's
  object through contrapi (verified: the media route refuses an object-store table). The
  bucket is keyless and private as decided. Which way?
  **A (recommended)**: the bucket keeps every uploaded original (up to 100 MB, private, never
  served); contrapi serves its own copies (the re-encoded original and the formats, up to 20 MB
  each) from Postgres at Strapi's `/uploads/…` addresses. **B**: Postgres only (uploads go
  straight into the database, the bucket unused). **C**: A now, and a FEEDBACK.md request so a
  later Vantage serves bucket objects through media routes; we then move the copies to the
  bucket. Recommendation: A + C.
- Q2 (Size limit; upload-and-formats.md): Strapi allows 1 GB. Ours serves at most 20 MB per file
  (the database column), so videos over 20 MB can't be shown. Limit uploads to 20 MB (recommended
  for LaunchPad: its largest file is 0.6 MB), or accept larger files that are kept in the bucket
  but not playable until Q1 C?
- Q3 (Formats; mockup file-details.html, the formats list): Strapi makes thumbnail 245×156,
  small 500, medium 750, large 1000 in the original's format, even when a format is bigger than
  the original (`large_rocket-4.png` is 2.1 MB, the original 0.56 MB). Keep exactly Strapi's
  (recommended for REST parity) / skip a format that comes out bigger than the original / also
  make WebP copies (10× smaller, but `formats` then differs from Strapi's)?
- Q4 (Delete a used file; usage-and-delete.md; mockup library.html, the delete dialog): Strapi
  deletes it and silently removes it from every entry, published ones and required logo images
  included. **A (recommended)**: refuse while used, listing where; B: Strapi's way; C: unlink
  from drafts, refuse when a published entry uses it.
- Q5 (Who sees and changes media; access.md): Strapi's Author sees and picks only the files they
  uploaded. Let authors see and pick every file, changing and deleting only their own
  (recommended), or Strapi's own-only? And for our extra roles: reviewers read only; translators
  upload and edit their own uploads (recommended)?
- Q6 (Import from URL; upload-and-formats.md "From a URL"): (a) the browser fetches the address
  and uploads it like a picked file, refused with a clear message when the other site doesn't
  allow it (recommended now); (b) contrapi fetches it on the server with Strapi's guards (more
  work, a new tool step); (c) leave it out.
- Q7 (Folder rights; folders.md): may an author rename, move or delete a folder they created
  when other people's files are inside? Recommended: only when every file inside is theirs
  (Strapi's rule for deleting).
- Q8 (Crop and focal point, "Save as copy"; Strapi 5.58 has it in the drawer): build it now, or
  postpone (recommended: postpone; LaunchPad's seed has no focal points and its frontends don't
  read them)?
- Q9 (Seed; import.md): (1) the seed links some logos twice and Strapi answers the lowest file id,
  so the live site shows "Rocket Story" with an Instagram icon; keep Strapi's answer (recommended,
  REST parity) or use the brand's own logo (file 27 etc.)? (2) Commit the media seed with its
  bytes (about 23 MB of SQL in git), or generate it from refs/ at setup (recommended)?
- Q10 (Signing locally; deployment.md): if `presign_put` can't sign with the personal gcloud
  account, may the implementer switch local ADC to impersonating
  `contrapi-media@steel-beanbag-461019-t0` (you grant yourself Token Creator on it)?
- Q11 (CI; deployment.md): CI doesn't touch the bucket (the tool and uploads are stubbed in
  scenario tests), or should a pull-request check upload one file to nonprod (needs GitHub
  keyless federation: a cloud identity for CI, which you asked to be asked about)?
- Q12 (SVG; serving-and-rest-shape.md): the 7 social icons are SVG. Serve uploaded SVGs as they
  are (sandboxed, shown in `<img>`, a direct visit downloads them; recommended), or turn them
  into PNG on upload (no script can survive, but they stop being vectors)?
- Q13 (Public files; serving-and-rest-shape.md): every file is public at `/uploads/…` as in
  Strapi, including files only used by draft entries. Keep (recommended), or only files used by a
  published entry are public?
- Q14 (Strapi's live screens): register a Strapi admin again in the browser so the library,
  the drawer and the picker can be compared with the mockups before they are approved.
- Q15 (Files dropped onto a field in the edit view; media-fields.md): they go to Home
  (recommended, as Strapi) or to a folder per content type (e.g. "Articles")?

## Answered

From the user, 2026-12-22:
- Q1 storage: **wait for Vantage** to serve bucket objects through media routes or signed links
  (no served copies in Postgres). 08 is paused; FEEDBACK.md "A private bucket's files can't reach
  a browser through the app".
- Q4 deleting a used file: refuse and list where it is used.
- Q12 SVG: kept as vector, served sandboxed.
- Wireframes: all five approved (`mockups/*.approved.png`).

Coordinator, 2026-12-22 (the analyst's recommendations): Q3 Strapi's formats, skipping any
bigger than the original; Q5 authors see and pick every file, change and delete only their own,
reviewers read only, translators upload and edit their own; Q6 import from URL postponed; Q7 an
author deletes a folder only if every file in it is theirs; Q8 crop/focal point postponed; Q9
keep Strapi's duplicate-logo answer, generate the demo bytes at setup; Q10 try personal ADC
signing first, ask before any impersonation grant; Q11 no bucket access in CI; Q13 every file
public, as in Strapi; Q15 files dropped on a field go to Home.

(none yet)

## Postponed

(none yet)
