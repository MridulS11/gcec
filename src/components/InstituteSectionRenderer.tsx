"use client";

import {
  getParagraphBlocks,
  type InstituteCustomSection,
} from "@/lib/institute-sections";

export function InstituteSectionContent({
  section,
}: {
  section: InstituteCustomSection;
}) {
  const type = section.type ?? "PARAGRAPH";

  if (type === "TABLE") {
    const headers = section.table?.headers ?? [];
    const rows = section.table?.rows ?? [];
    if (headers.length === 0) {
      return (
        <p className="text-xs text-slate-500">No table columns configured.</p>
      );
    }

    return (
      <div className="space-y-3">
        {section.content?.trim() && (
          <p className="whitespace-pre-line text-sm leading-relaxed text-slate-600 dark:text-slate-300">
            {section.content}
          </p>
        )}
        <div className="overflow-x-auto rounded-xl border border-slate-200 dark:border-slate-700">
          <table className="w-full border-collapse text-left text-xs">
            <thead>
              <tr className="bg-slate-100 text-[#0B1F3A] dark:bg-slate-800 dark:text-slate-100">
                {headers.map((header, colIdx) => (
                  <th
                    key={colIdx}
                    className="border-b border-r border-slate-200 px-3.5 py-2.5 font-bold last:border-r-0 dark:border-slate-700"
                  >
                    {header || `Column ${colIdx + 1}`}
                  </th>
                ))}
              </tr>
            </thead>
            <tbody>
              {rows.length === 0 ? (
                <tr>
                  <td
                    colSpan={headers.length}
                    className="px-3.5 py-4 text-center text-slate-500"
                  >
                    No rows added yet.
                  </td>
                </tr>
              ) : (
                rows.map((row, rowIdx) => (
                  <tr
                    key={rowIdx}
                    className="odd:bg-white even:bg-slate-50/70 dark:odd:bg-slate-900 dark:even:bg-slate-900/50"
                  >
                    {headers.map((_, colIdx) => (
                      <td
                        key={colIdx}
                        className="border-b border-r border-slate-200 px-3.5 py-2.5 text-slate-700 last:border-r-0 dark:border-slate-700 dark:text-slate-300"
                      >
                        {row[colIdx] ?? ""}
                      </td>
                    ))}
                  </tr>
                ))
              )}
            </tbody>
          </table>
        </div>
      </div>
    );
  }

  if (type === "IMAGES") {
    const items = section.images?.items ?? [];
    const columns = section.images?.columns ?? 2;
    const captionMode = section.images?.captionMode ?? "PER_IMAGE";
    const gridCaption = section.images?.gridCaption?.trim() ?? "";

    const gridColsClass =
      columns === 1
        ? "grid-cols-1"
        : columns === 3
          ? "grid-cols-1 sm:grid-cols-2 lg:grid-cols-3"
          : columns === 4
            ? "grid-cols-2 lg:grid-cols-4"
            : "grid-cols-1 sm:grid-cols-2";

    if (items.length === 0) {
      return (
        <p className="text-xs text-slate-500">
          No images added to this section yet.
        </p>
      );
    }

    const showPerImageCaption =
      captionMode === "PER_IMAGE" || captionMode === "BOTH";
    const showGridCaption =
      (captionMode === "PER_GRID" || captionMode === "BOTH") &&
      Boolean(gridCaption);

    return (
      <div className="space-y-3">
        {section.content?.trim() && (
          <p className="whitespace-pre-line text-sm leading-relaxed text-slate-600 dark:text-slate-300">
            {section.content}
          </p>
        )}
        <div className={`grid gap-3.5 ${gridColsClass}`}>
          {items.map((img) => (
            <figure
              key={img.id}
              className="overflow-hidden rounded-xl border border-slate-200 bg-slate-50 dark:border-slate-700 dark:bg-slate-900"
            >
              <div className="aspect-[16/10] w-full overflow-hidden bg-slate-100 dark:bg-slate-800">
                {/* eslint-disable-next-line @next/next/no-img-element */}
                <img
                  src={img.url}
                  alt={img.caption || section.title || "Institute section image"}
                  className="h-full w-full object-cover"
                />
              </div>
              {showPerImageCaption && img.caption?.trim() && (
                <figcaption className="px-3 py-2 text-xs text-slate-600 dark:text-slate-300">
                  {img.caption}
                </figcaption>
              )}
            </figure>
          ))}
        </div>
        {showGridCaption && (
          <p className="text-center text-xs italic text-slate-500 dark:text-slate-400">
            {gridCaption}
          </p>
        )}
      </div>
    );
  }

  const blocks = getParagraphBlocks(section);

  return (
    <div className="space-y-3">
      {blocks.map((block) => {
        if (block.kind === "POINTS") {
          const points = block.items.map((p) => p.trim()).filter(Boolean);
          if (points.length === 0) return null;
          return (
            <ul
              key={block.id}
              className="list-disc space-y-1.5 pl-5 text-sm leading-relaxed text-slate-600 dark:text-slate-300"
            >
              {points.map((point, idx) => (
                <li key={idx}>{point}</li>
              ))}
            </ul>
          );
        }

        if (!block.text.trim()) return null;
        return (
          <p
            key={block.id}
            className="whitespace-pre-line text-sm leading-relaxed text-slate-600 dark:text-slate-300"
          >
            {block.text}
          </p>
        );
      })}
    </div>
  );
}
