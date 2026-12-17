/**
 * All-inputs slice B — guest-list files in every real-world shape.
 * Byte fixtures are built in-test (no binary blobs in the repo).
 * Fail-before (head 1452f04): UTF-8 Arabic CSV without BOM opened as
 * mojibake (SheetJS assumes a legacy code page), UTF-16 was refused
 * by the NUL sniff, windows-1256 Arabic was mojibake, .ods/.xlsb/
 * .tsv/.txt were blocked at the upload gate although SheetJS parses
 * ods/xlsb, empty/header-only files returned [] silently, corrupt
 * and password files surfaced as one generic notice, a CSV phone
 * lost its leading zero, an unreadable seats cell silently became
 * the group label, and a pasted spreadsheet header became a guest.
 */
import { describe, expect, it } from "vitest";
import * as XLSX from "xlsx";
import {
  parseGuestListExcel,
  parseGuestListText,
} from "@/lib/shared/parse-guest-list";

const bytes = (s: string) => new TextEncoder().encode(s).buffer as ArrayBuffer;
const names = (rows: { name: string }[]) => rows.map((r) => r.name);

function utf16(s: string, littleEndian: boolean, bom = true): ArrayBuffer {
  const out = new Uint8Array((bom ? 2 : 0) + s.length * 2);
  let o = 0;
  if (bom) {
    out[o++] = littleEndian ? 0xff : 0xfe;
    out[o++] = littleEndian ? 0xfe : 0xff;
  }
  for (let i = 0; i < s.length; i++) {
    const c = s.charCodeAt(i);
    out[o++] = littleEndian ? c & 0xff : c >> 8;
    out[o++] = littleEndian ? c >> 8 : c & 0xff;
  }
  return out.buffer as ArrayBuffer;
}

/** Minimal stored zip with the given entry names (for format sniff). */
function fakeZip(entryNames: string[]): ArrayBuffer {
  const enc = new TextEncoder();
  const parts: Uint8Array[] = [];
  const centrals: Uint8Array[] = [];
  let offset = 0;
  for (const name of entryNames) {
    const n = enc.encode(name);
    const local = new DataView(new ArrayBuffer(30));
    local.setUint32(0, 0x04034b50, true);
    local.setUint16(26, n.length, true);
    parts.push(new Uint8Array(local.buffer), n);
    const central = new DataView(new ArrayBuffer(46));
    central.setUint32(0, 0x02014b50, true);
    central.setUint16(28, n.length, true);
    central.setUint32(42, offset, true);
    centrals.push(new Uint8Array(central.buffer), n);
    offset += 30 + n.length;
  }
  const cdSize = centrals.reduce((a, p) => a + p.length, 0);
  const end = new DataView(new ArrayBuffer(22));
  end.setUint32(0, 0x06054b50, true);
  end.setUint16(8, entryNames.length, true);
  end.setUint16(10, entryNames.length, true);
  end.setUint32(12, cdSize, true);
  end.setUint32(16, offset, true);
  const all = [...parts, ...centrals, new Uint8Array(end.buffer)];
  const out = new Uint8Array(all.reduce((a, p) => a + p.length, 0));
  let o = 0;
  for (const p of all) { out.set(p, o); o += p.length; }
  return out.buffer as ArrayBuffer;
}

function workbookBuffer(bookType: string, sheets: [string, unknown[][]][]): ArrayBuffer {
  const wb = XLSX.utils.book_new();
  for (const [name, aoa] of sheets) {
    XLSX.utils.book_append_sheet(wb, XLSX.utils.aoa_to_sheet(aoa), name);
  }
  return XLSX.write(wb, { type: "array", bookType: bookType as XLSX.BookType }) as ArrayBuffer;
}

describe("guest file encodings", () => {
  it("reads UTF-8 Arabic CSV with no BOM (Google Sheets export)", async () => {
    const rows = await parseGuestListExcel(bytes("الاسم,العدد\nمحمد علي,2\nسارة,٣\n"));
    expect(rows.map((r) => [r.name, r.partySize])).toEqual([
      ["محمد علي", 2],
      ["سارة", 3],
    ]);
  });

  it("reads UTF-8 BOM, UTF-16LE/BE with BOM, and UTF-16LE without BOM", async () => {
    const csv = "Name,Seats\nمحمد,2\n";
    for (const buf of [
      bytes("\uFEFF" + csv),
      utf16(csv, true),
      utf16(csv, false),
      utf16(csv, true, false),
    ]) {
      const rows = await parseGuestListExcel(buf);
      expect(rows.map((r) => [r.name, r.partySize])).toEqual([["محمد", 2]]);
    }
  });

  it("reads legacy windows-1256 Arabic (old Excel on Arabic Windows)", async () => {
    // محمد in windows-1256 bytes.
    const buf = new Uint8Array([
      ...new TextEncoder().encode("Name,Seats\n"),
      0xe3, 0xcd, 0xe3, 0xcf,
      ...new TextEncoder().encode(",2\n"),
    ]).buffer as ArrayBuffer;
    const rows = await parseGuestListExcel(buf);
    expect(rows.map((r) => [r.name, r.partySize])).toEqual([["محمد", 2]]);
  });

  it("keeps a legacy Western name readable (windows-1252 accents)", async () => {
    const buf = new Uint8Array([
      ...new TextEncoder().encode("Name,Seats\nRen"),
      0xe9, // é in windows-1252
      ...new TextEncoder().encode("e,2\n"),
    ]).buffer as ArrayBuffer;
    const rows = await parseGuestListExcel(buf);
    expect(names(rows)).toEqual(["Renée"]);
  });

  it("repairs double-encoded UTF-8 mojibake instead of importing it", async () => {
    // محمد علي encoded UTF-8, misread as windows-1252, saved as UTF-8.
    const original = new TextEncoder().encode("محمد علي");
    const mojibake = new TextDecoder("windows-1252").decode(original);
    const rows = await parseGuestListExcel(bytes(`Name,Seats\n${mojibake},2\n`));
    expect(names(rows)).toEqual(["محمد علي"]);
  });
});

describe("guest file delimiters and shapes", () => {
  it("reads semicolon (Arabic-locale Excel), tab and pipe CSV", async () => {
    for (const csv of [
      "Name;Seats;Phone\nMona;3;01012345678\n",
      "Name\tSeats\tPhone\nMona\t3\t01012345678\n",
      "Name|Seats|Phone\nMona|3|01012345678\n",
      "sep=;\nName;Seats\nMona;3\n",
    ]) {
      const rows = await parseGuestListExcel(bytes(csv));
      expect(rows[0].name).toBe("Mona");
      expect(rows[0].partySize).toBe(3);
    }
  });

  it("keeps the phone leading zero and strips the spreadsheet apostrophe", async () => {
    const rows = await parseGuestListExcel(
      bytes("Name,Phone\nMona,01012345678\nSara,'01098765432\n"),
    );
    expect(rows.map((r) => r.phone)).toEqual(["01012345678", "01098765432"]);
  });

  it("reads quoted commas, quoted newlines, CRLF and CR-only files", async () => {
    const quoted = await parseGuestListExcel(
      bytes('Name,Seats,Group\n"Ali, Mona",3,"Family\nside"\n'),
    );
    expect(quoted[0].name).toBe("Ali, Mona");
    expect(quoted[0].partySize).toBe(3);
    for (const csv of ["Name,Seats\r\nMona,3\r\n", "Name,Seats\rMona,3\r"]) {
      const rows = await parseGuestListExcel(bytes(csv));
      expect(rows.map((r) => [r.name, r.partySize])).toEqual([["Mona", 3]]);
    }
  });

  it("reads a plain .txt list, one guest per line", async () => {
    const rows = await parseGuestListExcel(bytes("Mona Ali (3)\nSara\n"));
    expect(rows.map((r) => [r.name, r.partySize])).toEqual([
      ["Mona Ali", 3],
      ["Sara", 1],
    ]);
  });

  it("warns on a formula-shaped name instead of importing it silently", async () => {
    const rows = await parseGuestListExcel(bytes("Name,Seats\n=SUM(A1:A2),3\n"));
    expect(rows[0].warning).toMatch(/formula/i);
  });

  it("warns when the seats cell is unreadable, never files it as group", async () => {
    const rows = await parseGuestListExcel(bytes("Name,Seats\nMona,two\n"));
    expect(rows[0]).toMatchObject({ name: "Mona", partySize: 1, group: null });
    expect(rows[0].warning).toMatch(/seat/i);
  });

  it("reads a seats cell written 3.0 by a spreadsheet", async () => {
    const rows = await parseGuestListExcel(bytes("Name,Seats\nMona,3.0\n"));
    expect(rows[0].partySize).toBe(3);
  });

  it("keeps duplicate-phone warnings", async () => {
    const rows = await parseGuestListExcel(
      bytes("Name,Phone\nMona,01012345678\nM. Ali,+201012345678\n"),
    );
    expect(rows[1].warning).toMatch(/phone/i);
  });
});

describe("guest workbook formats", () => {
  it("reads .ods and .xlsb workbooks SheetJS already supports", async () => {
    for (const bookType of ["ods", "xlsb", "xlsx", "xls"]) {
      const buf = workbookBuffer(bookType, [
        ["Guests", [["Name", "Seats"], ["Mona Ali", 3]]],
      ]);
      const rows = await parseGuestListExcel(buf);
      expect(rows.map((r) => [r.name, r.partySize]), bookType).toEqual([
        ["Mona Ali", 3],
      ]);
    }
  });

  it("skips an empty first sheet and warns when other sheets hold guests", async () => {
    const rows = await parseGuestListExcel(
      workbookBuffer("xlsx", [
        ["Cover", []],
        ["Guests", [["Name", "Seats"], ["Mona", 2]]],
      ]),
    );
    expect(names(rows)).toEqual(["Mona"]);
    const two = await parseGuestListExcel(
      workbookBuffer("xlsx", [
        ["Guests", [["Name"], ["Mona"]]],
        ["More", [["Name"], ["Sara"]]],
      ]),
    );
    expect(names(two)).toContain("Mona");
    expect(two.some((r) => /sheet/i.test(r.warning ?? ""))).toBe(true);
  });

  it("refuses Apple Numbers by name with the way out", async () => {
    const buf = fakeZip(["Index/Document.iwa", "Metadata/Properties.plist"]);
    await expect(parseGuestListExcel(buf)).rejects.toThrow(/Numbers/);
  });

  it("refuses a password-protected workbook by name", async () => {
    // Encrypted OOXML is an OLE container holding EncryptionInfo.
    const label = "EncryptionInfo";
    const ole = new Uint8Array(512 + label.length * 2);
    ole.set([0xd0, 0xcf, 0x11, 0xe0, 0xa1, 0xb1, 0x1a, 0xe1]);
    for (let i = 0; i < label.length; i++) ole[512 + i * 2] = label.charCodeAt(i);
    await expect(parseGuestListExcel(ole.buffer as ArrayBuffer)).rejects.toThrow(
      /password/i,
    );
  });

  it("refuses corrupt zip / PDF / HTML / JSON calmly, by reason", async () => {
    await expect(
      parseGuestListExcel(new Uint8Array([0x50, 0x4b, 0x03, 0x04, 1, 2, 3]).buffer as ArrayBuffer),
    ).rejects.toThrow(/damaged|corrupt/i);
    await expect(parseGuestListExcel(bytes("%PDF-1.7\n..."))).rejects.toThrow(/PDF/);
    await expect(
      parseGuestListExcel(bytes("<html><table><tr><td>Mona</td></tr></table></html>")),
    ).rejects.toThrow(/unsupported|format/i);
    await expect(
      parseGuestListExcel(bytes('[{"name":"Mona"}]')),
    ).rejects.toThrow(/unsupported|format/i);
  });
});

describe("guest file bounds and empty cases", () => {
  it("refuses empty, whitespace-only and header-only files by name", async () => {
    await expect(parseGuestListExcel(new ArrayBuffer(0))).rejects.toThrow(/empty/i);
    await expect(parseGuestListExcel(bytes("  \n\n"))).rejects.toThrow(/no guests/i);
    await expect(parseGuestListExcel(bytes("Name,Seats\n"))).rejects.toThrow(/no guests/i);
    await expect(
      parseGuestListExcel(workbookBuffer("xlsx", [["Guests", [["Name", "Seats"]]]])),
    ).rejects.toThrow(/no guests/i);
  });

  it("refuses more rows than the cap instead of truncating silently", async () => {
    const csv = "Name\n" + Array.from({ length: 10_001 }, (_, i) => `Guest ${i}`).join("\n");
    await expect(parseGuestListExcel(bytes(csv))).rejects.toThrow(/too many rows/i);
  });

  it("warns when extra columns or over-long cells had to be cut", async () => {
    const wide =
      "Name," + Array.from({ length: 20 }, (_, i) => `Extra${i}`).join(",") +
      "\nMona," + Array.from({ length: 20 }, () => "x").join(",") + "\n";
    const rows = await parseGuestListExcel(bytes(wide));
    expect(names(rows)).toContain("Mona");
    expect(rows.some((r) => /column|cut|long/i.test(r.warning ?? ""))).toBe(true);
    const longCell = await parseGuestListExcel(
      bytes(`Name,Group\nMona,${"x".repeat(600)}\n`),
    );
    expect(longCell.some((r) => /column|cut|long/i.test(r.warning ?? ""))).toBe(true);
  });
});

describe("paste path shapes", () => {
  it("reads a pasted spreadsheet block with its header row, any order", () => {
    const rows = parseGuestListText("Phone\tName\tSeats\n01012345678\tMona Ali\t3\n");
    expect(rows).toHaveLength(1);
    expect(rows[0]).toMatchObject({ name: "Mona Ali", partySize: 3, phone: "01012345678" });
  });

  it("reads tab-separated rows without a header", () => {
    const rows = parseGuestListText("Mona Ali\t3\t01012345678\nSara\t2\n");
    expect(rows.map((r) => [r.name, r.partySize, r.phone])).toEqual([
      ["Mona Ali", 3, "01012345678"],
      ["Sara", 2, null],
    ]);
  });

  it("reads CR-only lines, Arabic commas and WhatsApp dressing", () => {
    const rows = parseGuestListText(
      "*Mona Ali* ✅\rمحمد علي، ٣\r1. Sara (2) ✔️\r",
    );
    expect(rows.map((r) => [r.name, r.partySize])).toEqual([
      ["Mona Ali", 1],
      ["محمد علي", 3],
      ["Sara", 2],
    ]);
  });

  it("caps a huge paste with a named warning, never silent truncation", () => {
    const rows = parseGuestListText(
      Array.from({ length: 10_005 }, (_, i) => `Guest ${i}`).join("\n"),
    );
    expect(rows.length).toBeLessThanOrEqual(10_001);
    expect(rows.some((r) => /too many|first/i.test(r.warning ?? ""))).toBe(true);
  });
});
