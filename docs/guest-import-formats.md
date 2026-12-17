# Guest import — format matrix

What the guest-list import accepts, how each shape is read, and how
each failure is named. Parser: `src/lib/shared/parse-guest-list.ts`
(rows, bounds, refusals) + `src/lib/shared/guest-file-text.ts`
(decoding, delimited text, header vocabulary). Files are sniffed by
content, never by name. Bounds everywhere: 5 MB file, 10,000 guest
rows, 16 columns read, 500 characters per cell, zip expansion
ceiling checked from the central directory before inflation.

## Accepted

| Shape | How it is read |
| --- | --- |
| `.xlsx`, `.xlsb`, `.ods`, legacy `.xls` | Vendored SheetJS 0.20.3 (Apache-2.0). First sheet holding data; other sheets with guests warn instead of vanishing. |
| `.csv` comma / semicolon / tab / pipe | Delimiter sniffed outside quotes; Excel `sep=` first line honoured. Semicolon is the Arabic-locale Excel export. |
| `.tsv`, Google Sheets TSV/CSV export | Same delimited reader; cells stay strings, so phone leading zeros survive. |
| `.txt` one guest per line | Read like a paste (counts, groups, phones, Arabic-Indic digits). |
| Encodings: UTF-8 ± BOM, UTF-16LE/BE ± BOM, UTF-32 BOM | BOM wins; BOM-less UTF-16 by NUL pattern; strict UTF-8 next. |
| Legacy windows-1256 (Arabic) / windows-1252 (Western) | Chosen by whether the bytes read as Arabic words. |
| Double-encoded UTF-8 mojibake | Repaired only when provably clean (hints + strict re-decode). |
| Quoted fields, quoted newlines, CRLF / CR / LF | RFC-4180-shaped reader; ragged rows and blank lines tolerated. |
| Header row EN/AR, any order, title row above | Columns by name (name/first+last/seats/phone/group/company); email/meal/hall/note/status/table ignored, never folded into group. |
| Headerless grid | Positional: name, seats-or-group, then phone/group cells. |
| Paste: tabs, semicolons, Arabic comma, Arabic-Indic digits, WhatsApp bold/ticks, pasted header row | Same row reader; header paste maps columns by name. |

Partial problems never import in silence: a data row with no name, an
unreadable seats value, a formula-shaped name, duplicate name/phone,
cut columns/cells, unread extra sheets and an over-long paste all
surface as warnings on the review screen. Meal/hall column values
are still not imported (no field on the review/save path yet).

## Refused, by name (calm reason + way out, EN/AR)

| Case | Reason shown |
| --- | --- |
| Empty file | "Guest file is empty." |
| Header-only / no guest rows | "No guests found in that file…" |
| Over 5 MB, zip-bomb expansion, over 10,000 rows | Named size/row refusal; split and import in parts. |
| Apple Numbers (`.numbers`) | Named; export as Excel (.xlsx) or CSV from Numbers. |
| Password-protected workbook | Named; remove the password or export CSV. |
| Damaged/corrupt zip or workbook | "That file is damaged and could not be read." |
| PDF, photo (PNG/JPEG/GIF), HTML, JSON, other binary | Named by what it is, with the accepted shapes. |

Export stays CSV with UTF-8 BOM and formula-neutralised cells
(`src/features/guests/guest-csv.ts`), so an exported list re-imports
cleanly, Arabic names and `+20…` phones included.
