import { z } from "zod";

export type SectionBlockType = "PARAGRAPH" | "TABLE" | "IMAGES";
export type ImageCaptionMode = "PER_IMAGE" | "PER_GRID" | "BOTH";

export interface TableBlockData {
  headers: string[];
  rows: string[][];
}

export interface ImageItemData {
  id: string;
  url: string;
  caption?: string;
}

export interface ImagesBlockData {
  columns: 1 | 2 | 3 | 4;
  captionMode: ImageCaptionMode;
  gridCaption?: string;
  items: ImageItemData[];
}

export type ParagraphSubBlock =
  | { id: string; kind: "PARAGRAPH"; text: string }
  | { id: string; kind: "POINTS"; items: string[] };

export interface InstituteCustomSection {
  id: string;
  title: string;
  type?: SectionBlockType;
  content: string;
  bulletPoints?: string[];
  blocks?: ParagraphSubBlock[];
  table?: TableBlockData;
  images?: ImagesBlockData;
}

export const MAX_CUSTOM_SECTIONS = 20;
export const MAX_TABLE_COLUMNS = 8;
export const MAX_TABLE_ROWS = 20;
export const MAX_GRID_IMAGES = 8;

const TableBlockSchema = z.object({
  headers: z.array(z.string().max(120)).min(1).max(MAX_TABLE_COLUMNS),
  rows: z.array(z.array(z.string().max(500)).min(1).max(MAX_TABLE_COLUMNS)).max(MAX_TABLE_ROWS),
});

const ImageItemSchema = z.object({
  id: z.string().trim().min(1).max(80),
  url: z.string().trim().min(1).max(1000),
  caption: z.string().max(300).optional().default(""),
});

const ImagesBlockSchema = z.object({
  columns: z.union([z.literal(1), z.literal(2), z.literal(3), z.literal(4)]),
  captionMode: z.enum(["PER_IMAGE", "PER_GRID", "BOTH"]),
  gridCaption: z.string().max(500).optional().default(""),
  items: z.array(ImageItemSchema).max(MAX_GRID_IMAGES),
});

const ParagraphSubBlockSchema = z.discriminatedUnion("kind", [
  z.object({
    id: z.string().trim().min(1).max(80),
    kind: z.literal("PARAGRAPH"),
    text: z.string().max(5000),
  }),
  z.object({
    id: z.string().trim().min(1).max(80),
    kind: z.literal("POINTS"),
    items: z.array(z.string().max(500)).max(30),
  }),
]);

export const CustomSectionSchema = z.object({
  id: z.string().trim().min(1).max(80),
  title: z.string().trim().min(1, "Section title is required").max(120),
  type: z.enum(["PARAGRAPH", "TABLE", "IMAGES"]).optional().default("PARAGRAPH"),
  content: z.string().max(5000).optional().default(""),
  bulletPoints: z.array(z.string().max(500)).max(30).optional(),
  blocks: z.array(ParagraphSubBlockSchema).max(30).optional(),
  table: TableBlockSchema.optional(),
  images: ImagesBlockSchema.optional(),
});

export const UpdateInstituteProfileSchema = z.object({
  description: z.string().trim().max(4000).nullable().optional(),
  photoUrl: z.string().trim().max(1000).nullable().optional(),
  customSections: z.array(CustomSectionSchema).max(MAX_CUSTOM_SECTIONS).optional(),
});

export function normalizeCustomSection(raw: unknown): InstituteCustomSection | null {
  if (!raw || typeof raw !== "object") return null;
  const obj = raw as Record<string, unknown>;
  const id = typeof obj.id === "string" ? obj.id.trim() : "";
  const title = typeof obj.title === "string" ? obj.title : "";
  if (!id) return null;

  const rawType = obj.type;
  const type: SectionBlockType =
    rawType === "TABLE" || rawType === "IMAGES" ? rawType : "PARAGRAPH";

  const content = typeof obj.content === "string" ? obj.content : "";
  const bulletPoints = Array.isArray(obj.bulletPoints)
    ? obj.bulletPoints.filter((p): p is string => typeof p === "string")
    : undefined;

  let blocks: ParagraphSubBlock[] | undefined;
  if (Array.isArray(obj.blocks)) {
    const parsedBlocks: ParagraphSubBlock[] = [];
    obj.blocks.forEach((rawBlock, idx) => {
      if (!rawBlock || typeof rawBlock !== "object") return;
      const b = rawBlock as Record<string, unknown>;
      const bid =
        typeof b.id === "string" && b.id.trim()
          ? b.id.trim()
          : `${id}-blk-${idx}`;
      if (b.kind === "POINTS") {
        const items = Array.isArray(b.items)
          ? b.items.filter((it): it is string => typeof it === "string")
          : [];
        parsedBlocks.push({ id: bid, kind: "POINTS", items });
      } else {
        const text = typeof b.text === "string" ? b.text : "";
        parsedBlocks.push({ id: bid, kind: "PARAGRAPH", text });
      }
    });
    if (parsedBlocks.length > 0) {
      blocks = parsedBlocks;
    }
  }

  let table: TableBlockData | undefined;
  if (obj.table && typeof obj.table === "object") {
    const t = obj.table as Record<string, unknown>;
    const headers = Array.isArray(t.headers)
      ? t.headers.filter((h): h is string => typeof h === "string")
      : [];
    const rows = Array.isArray(t.rows)
      ? t.rows
          .filter((r): r is unknown[] => Array.isArray(r))
          .map((r) => r.map((c) => (typeof c === "string" ? c : "")))
      : [];
    if (headers.length > 0) {
      table = { headers, rows };
    }
  }

  let images: ImagesBlockData | undefined;
  if (obj.images && typeof obj.images === "object") {
    const im = obj.images as Record<string, unknown>;
    const rawCols = Number(im.columns);
    const columns: 1 | 2 | 3 | 4 =
      rawCols === 1 || rawCols === 3 || rawCols === 4 ? rawCols : 2;
    const rawMode = im.captionMode;
    const captionMode: ImageCaptionMode =
      rawMode === "PER_GRID" || rawMode === "BOTH" ? rawMode : "PER_IMAGE";
    const gridCaption =
      typeof im.gridCaption === "string" ? im.gridCaption : "";
    const items: ImageItemData[] = Array.isArray(im.items)
      ? im.items
          .filter((item): item is Record<string, unknown> => Boolean(item && typeof item === "object"))
          .map((item, idx) => ({
            id: typeof item.id === "string" && item.id.trim() ? item.id.trim() : `img-${idx}`,
            url: typeof item.url === "string" ? item.url.trim() : "",
            caption: typeof item.caption === "string" ? item.caption : "",
          }))
          .filter((item) => item.url.length > 0)
          .slice(0, MAX_GRID_IMAGES)
      : [];
    images = { columns, captionMode, gridCaption, items };
  }

  return {
    id,
    title,
    type,
    content,
    bulletPoints,
    blocks,
    table,
    images,
  };
}

export function getParagraphBlocks(
  sec: InstituteCustomSection,
): ParagraphSubBlock[] {
  if (Array.isArray(sec.blocks) && sec.blocks.length > 0) {
    return sec.blocks;
  }
  const synthesized: ParagraphSubBlock[] = [];
  if (sec.content?.trim()) {
    synthesized.push({
      id: `${sec.id}-para-0`,
      kind: "PARAGRAPH",
      text: sec.content,
    });
  }
  const pts = (sec.bulletPoints ?? []).filter((p) => p.trim());
  if (pts.length > 0) {
    synthesized.push({
      id: `${sec.id}-pts-0`,
      kind: "POINTS",
      items: pts,
    });
  }
  return synthesized;
}

export function normalizeCustomSections(raw: unknown): InstituteCustomSection[] {
  if (!Array.isArray(raw)) return [];
  return raw
    .map((item) => normalizeCustomSection(item))
    .filter((item): item is InstituteCustomSection => item !== null);
}

export function extractSectionImageUrls(rawSections: unknown): string[] {
  const sections = normalizeCustomSections(rawSections);
  const urls: string[] = [];
  for (const sec of sections) {
    if (sec.type === "IMAGES" && Array.isArray(sec.images?.items)) {
      for (const item of sec.images.items) {
        if (typeof item.url === "string" && item.url.trim()) {
          urls.push(item.url.trim());
        }
      }
    }
  }
  return urls;
}

export function getSectionTypeLabel(sec: InstituteCustomSection): string {
  const type = sec.type ?? "PARAGRAPH";
  if (type === "TABLE") return "Table";
  if (type === "IMAGES") {
    const count = sec.images?.items?.length ?? 0;
    return `Images (${count}/${MAX_GRID_IMAGES})`;
  }
  const blocks = getParagraphBlocks(sec);
  const hasPara = blocks.some((b) => b.kind === "PARAGRAPH" && b.text.trim());
  const hasPoints = blocks.some(
    (b) => b.kind === "POINTS" && b.items.some((p) => p.trim()),
  );
  if (hasPara && hasPoints) return "Paragraph & Points";
  if (hasPoints) return "Points";
  return "Paragraph";
}
