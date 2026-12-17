/** All-inputs slice A (2026-12-17): every image format a host may
 *  actually upload, decided by magic bytes — never by the name the
 *  file arrived with. Pure decisions only; canvas decode is the
 *  browser's job and its failure must be a calm known message. */
import { describe, expect, it } from "vitest";
import {
  decodeOrder,
  decodePlan,
  extensionFormat,
  mimeFormat,
  sniffImageDimensions,
  sniffImageFormat,
  svgActiveContentProblem,
  svgIntrinsicSize,
  svgWithRasterSize,
  unsupportedFormatName,
} from "@/lib/shared/image-format";
import { PHOTO_ACCEPT, photoFileProblem } from "@/lib/shared/photo-compress";
import { resizePhotoFile, validatePhotoFile } from "@/lib/photo";
import { LOGO_ACCEPT, validateLogoFile } from "@/lib/shared/organizer-logo";
import { translateKnownMessage } from "@/lib/i18n-known-messages";
import { ar } from "@/lib/i18n/ar";
import { en } from "@/lib/i18n/en";

const bytes = (...parts: Array<number[] | string>): Uint8Array => {
  const out: number[] = [];
  for (const part of parts) {
    if (typeof part === "string") for (const ch of part) out.push(ch.charCodeAt(0));
    else out.push(...part);
  }
  return new Uint8Array(out);
};
const u32be = (n: number) => [(n >>> 24) & 255, (n >>> 16) & 255, (n >>> 8) & 255, n & 255];
const u32le = (n: number) => [n & 255, (n >>> 8) & 255, (n >>> 16) & 255, (n >>> 24) & 255];
const u16le = (n: number) => [n & 255, (n >>> 8) & 255];
const u16be = (n: number) => [(n >>> 8) & 255, n & 255];

const PNG = bytes([0x89], "PNG", [0x0d, 0x0a, 0x1a, 0x0a], u32be(13), "IHDR", u32be(800), u32be(600));
const JPEG = bytes([0xff, 0xd8, 0xff, 0xe0], u16be(16), "JFIF\0", [0, 1, 0, 0, 1, 0, 1, 0, 0]);
const GIF = bytes("GIF89a", u16le(320), u16le(240), [0x70, 0, 0]);
const WEBP = bytes("RIFF", u32le(100), "WEBPVP8 ", u32le(10), [0, 0, 0, 0x9d, 0x01, 0x2a], u16le(640), u16le(480));
const ftyp = (brand: string) => bytes(u32be(24), "ftyp", brand, u32be(0), brand, "mif1");

describe("sniffImageFormat — content wins over name and MIME", () => {
  it("recognises every decodable raster/vector format", () => {
    expect(sniffImageFormat(JPEG)?.format).toBe("jpeg");
    expect(sniffImageFormat(PNG)?.format).toBe("png");
    expect(sniffImageFormat(GIF)?.format).toBe("gif");
    expect(sniffImageFormat(WEBP)?.format).toBe("webp");
    expect(sniffImageFormat(ftyp("avif"))?.format).toBe("avif");
    expect(sniffImageFormat(ftyp("avis"))).toMatchObject({ format: "avif", animated: true });
    expect(sniffImageFormat(ftyp("heic"))?.format).toBe("heic");
    expect(sniffImageFormat(ftyp("heics"))?.format).toBe("heic");
    expect(sniffImageFormat(ftyp("mif1"))?.format).toBe("heif");
    expect(sniffImageFormat(ftyp("msf1"))?.format).toBe("heif");
    expect(sniffImageFormat(bytes("BM", u32le(54), [0, 0, 0, 0], u32le(54)))?.format).toBe("bmp");
    expect(sniffImageFormat(bytes("II", [42, 0], u32le(8)))?.format).toBe("tiff");
    expect(sniffImageFormat(bytes("MM", [0, 42], u32be(8)))?.format).toBe("tiff");
    expect(sniffImageFormat(bytes([0, 0, 1, 0], u16le(1)))?.format).toBe("ico");
    expect(sniffImageFormat(bytes("<svg xmlns='http://www.w3.org/2000/svg'></svg>"))?.format).toBe("svg");
  });
  it("flags animation so the pipeline keeps the first frame on purpose", () => {
    const apng = bytes(PNG as unknown as number[], u32be(8), "acTL");
    expect(sniffImageFormat(apng)).toMatchObject({ format: "png", animated: true });
    expect(sniffImageFormat(PNG)?.animated).toBe(false);
    const webpAnim = bytes("RIFF", u32le(100), "WEBPVP8X", u32le(10), [0x02, 0, 0, 0]);
    expect(sniffImageFormat(webpAnim)).toMatchObject({ format: "webp", animated: true });
  });
  it("refuses non-images, empty and truncated files", () => {
    expect(sniffImageFormat(bytes("%PDF-1.7"))).toBeNull();
    expect(sniffImageFormat(bytes("MZ", [0x90, 0]))).toBeNull();
    expect(sniffImageFormat(bytes("PK", [3, 4]))).toBeNull();
    expect(sniffImageFormat(new Uint8Array(0))).toBeNull();
    expect(sniffImageFormat(bytes([0x89], "PNG"))).toBeNull();
    expect(sniffImageFormat(bytes("<html><body><svg></svg></body></html>"))).toBeNull();
    expect(sniffImageFormat(bytes("BM this is just text"))).toBeNull();
  });
  it("sniffs SVG past BOM, XML declaration, comments and doctype", () => {
    const svg = bytes([0xef, 0xbb, 0xbf], "  <?xml version='1.0'?><!-- made --><!DOCTYPE svg><svg viewBox='0 0 10 10'/>");
    expect(sniffImageFormat(svg)?.format).toBe("svg");
  });
});

describe("sniffImageDimensions — bomb guard reads the header first", () => {
  it("reads PNG/GIF/BMP/WebP/ICO/TIFF dimensions", () => {
    expect(sniffImageDimensions(PNG, "png")).toEqual({ width: 800, height: 600 });
    expect(sniffImageDimensions(GIF, "gif")).toEqual({ width: 320, height: 240 });
    const bmp = bytes("BM", u32le(54), [0, 0, 0, 0], u32le(54), u32le(40), u32le(1024), u32le(768));
    expect(sniffImageDimensions(bmp, "bmp")).toEqual({ width: 1024, height: 768 });
    expect(sniffImageDimensions(WEBP, "webp")).toEqual({ width: 640, height: 480 });
    const ico = bytes([0, 0, 1, 0], u16le(2), [16, 16, 0, 0], u16le(1), u16le(32), u32le(100), u32le(38),
      [0, 0, 0, 0], u16le(1), u16le(32), u32le(900), u32le(138));
    expect(sniffImageDimensions(ico, "ico")).toEqual({ width: 256, height: 256 });
    const tiff = bytes("II", [42, 0], u32le(8), u16le(2),
      u16le(256), u16le(4), u32le(1), u32le(4000),
      u16le(257), u16le(3), u32le(1), u16le(3000), [0, 0], u32le(0));
    expect(sniffImageDimensions(tiff, "tiff")).toEqual({ width: 4000, height: 3000 });
  });
  it("reads JPEG SOF and AVIF/HEIC ispe dimensions", () => {
    const jpeg = bytes(JPEG as unknown as number[], [0xff, 0xc0], u16be(17), [8], u16be(3024), u16be(4032));
    expect(sniffImageDimensions(jpeg, "jpeg")).toEqual({ width: 4032, height: 3024 });
    const avif = bytes(ftyp("avif") as unknown as number[], u32be(20), "ispe", u32be(0), u32be(1920), u32be(1080));
    expect(sniffImageDimensions(avif, "avif")).toEqual({ width: 1920, height: 1080 });
  });
  it("returns null instead of guessing on truncated headers", () => {
    expect(sniffImageDimensions(bytes([0x89], "PNG"), "png")).toBeNull();
    expect(sniffImageDimensions(JPEG, "jpeg")).toBeNull();
  });
});

describe("decodePlan — huge dimensions never reach a full-size canvas", () => {
  it("decodes phone photos directly", () => {
    expect(decodePlan({ width: 4032, height: 3024 }).action).toBe("direct");
    expect(decodePlan(null).action).toBe("direct");
  });
  it("scaled-decodes very large real photos instead of refusing them", () => {
    expect(decodePlan({ width: 16384, height: 12288 }).action).toBe("scaled");
  });
  it("refuses decompression-bomb headers before any decode", () => {
    expect(decodePlan({ width: 100000, height: 100000 }).action).toBe("refuse");
    expect(decodePlan({ width: 70000, height: 10 }).action).toBe("refuse");
    expect(decodePlan({ width: 0, height: 0 }).action).toBe("refuse");
  });
});

describe("decodeOrder — bitmap first frame, img fallback, SVG via img only", () => {
  it("orders decoders per format", () => {
    expect(decodeOrder("svg")).toEqual(["img"]);
    expect(decodeOrder("gif")).toEqual(["bitmap", "img"]);
    expect(decodeOrder("tiff")).toEqual(["bitmap", "img"]);
    expect(decodeOrder("heic")).toEqual(["bitmap", "img"]);
  });
});

describe("photoFileProblem — accept everything a host may share", () => {
  it("accepts all formats by MIME, alias MIME, or bare extension", () => {
    for (const [name, type] of [
      ["a.gif", "image/gif"], ["a.avif", "image/avif"], ["a.bmp", "image/bmp"],
      ["a.tiff", "image/tiff"], ["a.svg", "image/svg+xml"], ["a.ico", "image/x-icon"],
      ["a.jfif", "image/jpeg"], ["a.jpg", "image/pjpeg"], ["a.bmp", "image/x-ms-bmp"],
      ["IMG_1.HEICS", ""], ["scan.TIF", ""], ["photo", "image/png"],
      ["shared", "application/octet-stream"], ["shared", ""],
    ] as const) {
      expect(photoFileProblem(name, type, 1000), name).toBeNull();
    }
  });
  it("names empty, unsupported-camera and non-photo refusals apart", () => {
    expect(photoFileProblem("a.jpg", "image/jpeg", 0)).toBe("empty");
    expect(photoFileProblem("a.dng", "", 1000)).toBe("unsupported-format");
    expect(photoFileProblem("a.psd", "image/vnd.adobe.photoshop", 1000)).toBe("unsupported-format");
    expect(photoFileProblem("a.pdf", "application/pdf", 1000)).toBe("not-a-photo");
    expect(photoFileProblem("a.exe", "", 1000)).toBe("not-a-photo");
  });
  it("picker accept list offers every format, no wildcard", () => {
    for (const token of [".gif", ".avif", ".bmp", ".tiff", ".svg", ".ico", ".jfif", ".heics", "image/svg+xml"]) {
      expect(PHOTO_ACCEPT).toContain(token);
    }
    expect(PHOTO_ACCEPT).not.toContain("image/*");
    expect(LOGO_ACCEPT).toBe(PHOTO_ACCEPT);
  });
});

describe("extension/mime classification", () => {
  it("maps aliases and uppercase, names RAW/PSD for calm refusal", () => {
    expect(extensionFormat("A.JFIF")).toBe("jpeg");
    expect(extensionFormat("a.tif")).toBe("tiff");
    expect(mimeFormat("image/pjpeg")).toBe("jpeg");
    expect(mimeFormat("image/vnd.microsoft.icon")).toBe("ico");
    expect(mimeFormat("application/pdf")).toBeNull();
    expect(unsupportedFormatName("IMG_1.CR2")).toBe("CR2");
    expect(unsupportedFormatName("a.psd")).toBe("PSD");
    expect(unsupportedFormatName("a.jpg")).toBeNull();
  });
});

describe("SVG safety — rasterize photos, harden stored logos", () => {
  it("reads intrinsic size from width/height or viewBox", () => {
    expect(svgIntrinsicSize("<svg width='640' height='480'></svg>")).toEqual({ width: 640, height: 480 });
    expect(svgIntrinsicSize("<svg viewBox='0 0 24 12'></svg>")).toEqual({ width: 24, height: 12 });
    expect(svgIntrinsicSize("<svg></svg>")).toBeNull();
  });
  it("injects an explicit raster size without touching the artwork", () => {
    const out = svgWithRasterSize("<svg viewBox='0 0 24 12'><rect/></svg>", 1600, 800);
    expect(out).toContain("width=\"1600\"");
    expect(out).toContain("<rect/>");
  });
  it("flags script-bearing SVG for the stored-logo gate", () => {
    expect(svgActiveContentProblem("<svg><script>alert(1)</script></svg>")).not.toBeNull();
    expect(svgActiveContentProblem("<svg onload='x()'></svg>")).not.toBeNull();
    expect(svgActiveContentProblem("<svg><a href='javascript:x()'/></svg>")).not.toBeNull();
    expect(svgActiveContentProblem("<svg><foreignObject/></svg>")).not.toBeNull();
    expect(svgActiveContentProblem("<svg viewBox='0 0 1 1'><rect fill='red'/></svg>")).toBeNull();
    expect(svgActiveContentProblem("<svg><text>online = fun</text></svg>")).toBeNull();
  });
});

describe("logo file gate — same formats, same calm codes", () => {
  const file = (name: string, type: string, size = 1000) =>
    new File([new Uint8Array(size)], name, { type });
  it("accepts gif/heic/tiff/no-MIME logos for decode", () => {
    expect(validateLogoFile(file("a.gif", "image/gif"))).toBeNull();
    expect(validateLogoFile(file("a.heic", ""))).toBeNull();
    expect(validateLogoFile(file("a.TIFF", ""))).toBeNull();
    expect(validateLogoFile(file("a.svg", "image/svg+xml"))).toBeNull();
  });
  it("refuses empty, RAW and non-images with existing codes", () => {
    expect(validateLogoFile(file("a.png", "image/png", 0))).toBe("unreadable");
    expect(validateLogoFile(file("a.dng", ""))).toBe("wrong-type");
    expect(validateLogoFile(file("a.pdf", "application/pdf"))).toBe("wrong-type");
  });
});

describe("calm known messages — EN names the format, AR stays in-language", () => {
  it("validatePhotoFile messages all translate", () => {
    const empty = validatePhotoFile(new File([], "a.jpg", { type: "image/jpeg" }))!;
    const dng = validatePhotoFile(new File([new Uint8Array(9)], "a.dng"))!;
    expect(dng).toContain("DNG");
    expect(translateKnownMessage(empty, ar)).toBe(ar.photoNotPhoto);
    expect(translateKnownMessage(dng, ar)).toBe(ar.photoNotPhoto);
    expect(translateKnownMessage(dng, en)).toBe(dng);
  });
  it("wrong-content files are refused by sniff before any decode", async () => {
    const fake = new File(["%PDF-1.7 not a photo"], "photo.jpg", { type: "image/jpeg" });
    await expect(resizePhotoFile(fake)).rejects.toThrow(/not a photo/);
    const empty = new File([], "photo.jpg", { type: "image/jpeg" });
    await expect(resizePhotoFile(empty)).rejects.toThrow(/empty/);
  });
});

describe("stored-logo server gate — SVG hardened, stored types unchanged", () => {
  it("refuses script-bearing and fake SVG, accepts clean SVG", async () => {
    const { validateLogoDataUrl } = await import("@/lib/shared/organizer-logo-server");
    const url = (svg: string) =>
      `data:image/svg+xml;base64,${Buffer.from(svg).toString("base64")}`;
    expect(validateLogoDataUrl(url("<svg viewBox='0 0 1 1'><rect/></svg>"))).toBeNull();
    expect(validateLogoDataUrl(url("<svg><script>alert(1)</script></svg>"))).toBe("unreadable");
    expect(validateLogoDataUrl(url("<html>not svg</html>"))).toBe("unreadable");
    expect(validateLogoDataUrl("data:image/gif;base64,R0lGODlhAQABAAAAACw=")).toBe("wrong-type");
  });
});

describe("picker accept unification — no hardcoded image accept lists", () => {
  it("every photo/logo input uses PHOTO_ACCEPT / LOGO_ACCEPT", async () => {
    const { readFileSync } = await import("node:fs");
    const files = [
      "src/app/halls/new/HallBuilder.tsx",
      "src/components/new-event/StepDescribe.tsx",
      "src/components/new-event/VenuePhotoSection.tsx",
      "src/components/settings/HallChoicePicker.tsx",
      "src/components/settings/InvitationEditor.tsx",
      "src/components/settings/WeddingFilmSection.tsx",
      "src/components/settings/SettingsHallSection.tsx",
    ];
    for (const file of files) {
      const text = readFileSync(file, "utf-8");
      expect(text, file).toContain("accept={PHOTO_ACCEPT}");
      expect(text, file).not.toContain('accept="image/');
    }
    const logo = readFileSync("src/app/home/profile/ProfileIdentitySections.tsx", "utf-8");
    expect(logo).toContain("accept={LOGO_ACCEPT}");
  });
});
