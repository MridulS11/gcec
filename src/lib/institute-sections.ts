import { z } from "zod";

export type SectionBlockType = "PARAGRAPH" | "TABLE" | "IMAGES" | "EXPENSE_TABLE";
export type ImageCaptionMode = "PER_IMAGE" | "PER_GRID" | "BOTH";
export type TextSizeScale = "sm" | "base" | "lg" | "xl";

export interface TextFormattingStyle {
  fontSize?: TextSizeScale;
  bold?: boolean;
  italic?: boolean;
  underline?: boolean;
}

export interface TableBlockData {
  headers: string[];
  rows: string[][];
  fullWidthRows?: number[];
}

export interface ExpenseRowItem {
  id: string;
  label: string;
  amount: number;
  notes?: string;
}

export interface ExpenseTableBlockData {
  currency: string;
  rows: ExpenseRowItem[];
  updatedAt: string;
  note?: string;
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
  | { id: string; kind: "PARAGRAPH"; text: string; style?: TextFormattingStyle }
  | { id: string; kind: "POINTS"; items: string[]; style?: TextFormattingStyle };

export interface InstituteCustomSection {
  id: string;
  title: string;
  type?: SectionBlockType;
  content: string;
  bulletPoints?: string[];
  blocks?: ParagraphSubBlock[];
  table?: TableBlockData;
  images?: ImagesBlockData;
  expenseTable?: ExpenseTableBlockData;
}

export const MAX_CUSTOM_SECTIONS = 20;
export const MAX_TABLE_COLUMNS = 8;
export const MAX_TABLE_ROWS = 20;
export const MAX_EXPENSE_ROWS = 30;
export const MAX_GRID_IMAGES = 8;

const TextFormattingStyleSchema = z
  .object({
    fontSize: z.enum(["sm", "base", "lg", "xl"]).optional(),
    bold: z.boolean().optional(),
    italic: z.boolean().optional(),
    underline: z.boolean().optional(),
  })
  .optional();

const TableBlockSchema = z.object({
  headers: z.array(z.string().max(120)).min(1).max(MAX_TABLE_COLUMNS),
  rows: z
    .array(z.array(z.string().max(500)).min(1).max(MAX_TABLE_COLUMNS))
    .max(MAX_TABLE_ROWS),
  fullWidthRows: z.array(z.number().int().min(0)).max(MAX_TABLE_ROWS).optional(),
});

const ExpenseRowSchema = z.object({
  id: z.string().trim().min(1).max(80),
  label: z.string().max(160),
  amount: z.number().finite().min(0).max(100000000),
  notes: z.string().max(300).optional().default(""),
});

const ExpenseTableBlockSchema = z.object({
  currency: z.string().trim().min(3).max(8).default("USD"),
  rows: z.array(ExpenseRowSchema).max(MAX_EXPENSE_ROWS),
  updatedAt: z.string().max(64).optional().default(""),
  note: z.string().max(500).optional().default(""),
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
    style: TextFormattingStyleSchema,
  }),
  z.object({
    id: z.string().trim().min(1).max(80),
    kind: z.literal("POINTS"),
    items: z.array(z.string().max(500)).max(30),
    style: TextFormattingStyleSchema,
  }),
]);

export const CustomSectionSchema = z.object({
  id: z.string().trim().min(1).max(80),
  title: z.string().trim().min(1, "Section title is required").max(120),
  type: z
    .enum(["PARAGRAPH", "TABLE", "IMAGES", "EXPENSE_TABLE"])
    .optional()
    .default("PARAGRAPH"),
  content: z.string().max(5000).optional().default(""),
  bulletPoints: z.array(z.string().max(500)).max(30).optional(),
  blocks: z.array(ParagraphSubBlockSchema).max(30).optional(),
  table: TableBlockSchema.optional(),
  images: ImagesBlockSchema.optional(),
  expenseTable: ExpenseTableBlockSchema.optional(),
});

export const UpdateInstituteProfileSchema = z.object({
  description: z.string().trim().max(4000).nullable().optional(),
  photoUrl: z.string().trim().max(1000).nullable().optional(),
  customSections: z
    .array(CustomSectionSchema)
    .max(MAX_CUSTOM_SECTIONS)
    .refine(
      (sections) =>
        sections.filter((s) => s.type === "EXPENSE_TABLE").length <= 1,
      {
        message: "Only 1 Expense Table section is allowed per institute page.",
      },
    )
    .optional(),
});

function normalizeTextStyle(raw: unknown): TextFormattingStyle | undefined {
  if (!raw || typeof raw !== "object") return undefined;
  const s = raw as Record<string, unknown>;
  const style: TextFormattingStyle = {};
  if (
    s.fontSize === "sm" ||
    s.fontSize === "base" ||
    s.fontSize === "lg" ||
    s.fontSize === "xl"
  ) {
    style.fontSize = s.fontSize;
  }
  if (s.bold === true) style.bold = true;
  if (s.italic === true) style.italic = true;
  if (s.underline === true) style.underline = true;
  return Object.keys(style).length > 0 ? style : undefined;
}

export function normalizeCustomSection(raw: unknown): InstituteCustomSection | null {
  if (!raw || typeof raw !== "object") return null;
  const obj = raw as Record<string, unknown>;
  const id = typeof obj.id === "string" ? obj.id.trim() : "";
  const title = typeof obj.title === "string" ? obj.title : "";
  if (!id) return null;

  const rawType = obj.type;
  const type: SectionBlockType =
    rawType === "TABLE" ||
    rawType === "IMAGES" ||
    rawType === "EXPENSE_TABLE"
      ? rawType
      : "PARAGRAPH";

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
      const style = normalizeTextStyle(b.style);
      if (b.kind === "POINTS") {
        const items = Array.isArray(b.items)
          ? b.items.filter((it): it is string => typeof it === "string")
          : [];
        parsedBlocks.push({
          id: bid,
          kind: "POINTS",
          items,
          ...(style ? { style } : {}),
        });
      } else {
        const text = typeof b.text === "string" ? b.text : "";
        parsedBlocks.push({
          id: bid,
          kind: "PARAGRAPH",
          text,
          ...(style ? { style } : {}),
        });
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
      const fullWidthRows = Array.isArray(t.fullWidthRows)
        ? Array.from(
            new Set(
              t.fullWidthRows.filter(
                (idx): idx is number =>
                  typeof idx === "number" &&
                  Number.isInteger(idx) &&
                  idx >= 0 &&
                  idx < rows.length,
              ),
            ),
          )
        : undefined;
      table = {
        headers,
        rows,
        ...(fullWidthRows && fullWidthRows.length > 0
          ? { fullWidthRows }
          : {}),
      };
    }
  }

  let expenseTable: ExpenseTableBlockData | undefined;
  if (obj.expenseTable && typeof obj.expenseTable === "object") {
    const et = obj.expenseTable as Record<string, unknown>;
    const currency =
      typeof et.currency === "string" && et.currency.trim()
        ? et.currency.trim().toUpperCase().slice(0, 8)
        : "USD";
    const updatedAt = typeof et.updatedAt === "string" ? et.updatedAt : "";
    const note = typeof et.note === "string" ? et.note : "";
    const rows: ExpenseRowItem[] = Array.isArray(et.rows)
      ? et.rows
          .filter((r): r is Record<string, unknown> => Boolean(r && typeof r === "object"))
          .map((r, idx) => ({
            id:
              typeof r.id === "string" && r.id.trim()
                ? r.id.trim()
                : `${id}-exp-${idx}`,
            label: typeof r.label === "string" ? r.label : "",
            amount:
              typeof r.amount === "number" && Number.isFinite(r.amount) && r.amount >= 0
                ? r.amount
                : Math.max(0, Number(r.amount) || 0),
            notes: typeof r.notes === "string" ? r.notes : "",
          }))
          .slice(0, MAX_EXPENSE_ROWS)
      : [];
    expenseTable = { currency, rows, updatedAt, note };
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
    expenseTable,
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
  if (type === "EXPENSE_TABLE") return "Expense Table (Annual)";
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
