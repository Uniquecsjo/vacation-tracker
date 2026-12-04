import { unzipSync } from "fflate";
import { serialToMDY } from "./dates";
import { WorkbookError } from "./types";

const BUILTIN_DATE_FORMATS = new Set([14, 15, 16, 17, 18, 19, 20, 21, 22, 45, 46, 47]);

function decodeXml(value: string): string {
  if (!value.includes("&")) return value;
  return value
    .replace(/&#x([0-9a-fA-F]+);/g, (_, hex: string) => String.fromCodePoint(parseInt(hex, 16)))
    .replace(/&#(\d+);/g, (_, num: string) => String.fromCodePoint(parseInt(num, 10)))
    .replace(/&lt;/g, "<")
    .replace(/&gt;/g, ">")
    .replace(/&quot;/g, '"')
    .replace(/&apos;/g, "'")
    .replace(/&amp;/g, "&");
}

function attr(tag: string, name: string): string {
  const key = `${name}="`;
  let start = tag.indexOf(key);
  while (start > 0 && tag[start - 1] !== " " && tag[start - 1] !== "<") {
    start = tag.indexOf(key, start + key.length);
  }
  if (start < 0) return "";
  const from = start + key.length;
  const end = tag.indexOf('"', from);
  if (end < 0) return "";
  return decodeXml(tag.slice(from, end));
}

function joinPath(baseFile: string, target: string): string {
  if (target.startsWith("/")) return target.replace(/^\/+/, "");
  const parts = baseFile.split("/").slice(0, -1).concat(target.split("/"));
  const out: string[] = [];
  for (const part of parts) {
    if (!part || part === ".") continue;
    if (part === "..") out.pop();
    else out.push(part);
  }
  return out.join("/");
}

function isDateFormat(code: string): boolean {
  const stripped = code.replace(/\[[^\]]*\]/g, "").replace(/"[^"]*"/g, "");
  return /[yd]/i.test(stripped);
}

function dateStyleIndexes(stylesXml: string): Set<number> {
  const custom = new Map<number, boolean>();
  for (const tag of stylesXml.match(/<numFmt\b[^>]*>/g) ?? []) {
    const id = Number(attr(tag, "numFmtId"));
    custom.set(id, isDateFormat(attr(tag, "formatCode")));
  }
  const block = stylesXml.match(/<cellXfs\b[^>]*>([\s\S]*?)<\/cellXfs>/);
  const indexes = new Set<number>();
  const tags = block?.[1].match(/<xf\b[^>]*\/?>/g) ?? [];
  tags.forEach((tag, index) => {
    const id = Number(attr(tag, "numFmtId"));
    const isDate = custom.has(id) ? custom.get(id) === true : BUILTIN_DATE_FORMATS.has(id);
    if (isDate) indexes.add(index);
  });
  return indexes;
}

function sharedStrings(xml: string): string[] {
  if (!xml) return [];
  const items = xml.match(/<si\b[^>]*>[\s\S]*?<\/si>|<si\b[^>]*\/>/g) ?? [];
  return items.map((item) => {
    const cleaned = item.replace(/<rPh\b[\s\S]*?<\/rPh>/g, "").replace(/<phoneticPr\b[^>]*\/>/g, "");
    const texts = [...cleaned.matchAll(/<t\b[^>]*>([\s\S]*?)<\/t>/g)].map((match) => decodeXml(match[1]));
    return texts.join("");
  });
}

function columnIndex(ref: string): number {
  let n = 0;
  for (let i = 0; i < ref.length; i++) {
    const code = ref.charCodeAt(i);
    if (code >= 65 && code <= 90) n = n * 26 + (code - 64);
    else if (code >= 97 && code <= 122) n = n * 26 + (code - 96);
    else break;
  }
  return n - 1;
}

function elementText(xml: string, tag: string): string {
  const open = xml.indexOf(`<${tag}`);
  if (open < 0) return "";
  const gt = xml.indexOf(">", open);
  if (gt < 0 || xml[gt - 1] === "/") return "";
  const close = xml.indexOf(`</${tag}>`, gt);
  if (close < 0) return "";
  return xml.slice(gt + 1, close);
}

function inlineText(xml: string): string {
  let cursor = 0;
  let text = "";
  while (cursor < xml.length) {
    const open = xml.indexOf("<t", cursor);
    if (open < 0) break;
    const next = xml[open + 2];
    if (next !== ">" && next !== " " && next !== "/") {
      cursor = open + 2;
      continue;
    }
    const gt = xml.indexOf(">", open);
    if (gt < 0) break;
    if (xml[gt - 1] === "/") {
      cursor = gt + 1;
      continue;
    }
    const close = xml.indexOf("</t>", gt);
    if (close < 0) break;
    text += decodeXml(xml.slice(gt + 1, close));
    cursor = close + 4;
  }
  return text;
}

function cellText(
  inner: string,
  type: string,
  style: string,
  strings: string[],
  dateStyles: Set<number>,
): string {
  if (type === "s") {
    const rawIndex = elementText(inner, "v");
    const index = Number(rawIndex);
    if (!rawIndex || !Number.isInteger(index) || index < 0 || index >= strings.length) {
      throw new WorkbookError("This Excel file looks damaged (a text cell could not be read).");
    }
    return strings[index] ?? "";
  }
  if (type === "inlineStr") return inlineText(inner);
  const raw = elementText(inner, "v");
  if (!raw) return "";
  const value = decodeXml(raw).trim();
  if ((type === "" || type === "n") && style !== "" && dateStyles.has(Number(style))) {
    const serial = Number(value);
    if (Number.isFinite(serial)) return serialToMDY(serial);
  }
  return value;
}

function sheetGrid(xml: string, strings: string[], dateStyles: Set<number>): string[][] {
  const rows: string[][] = [];
  let cursor = 0;
  while (cursor < xml.length) {
    const rowStart = xml.indexOf("<row", cursor);
    if (rowStart < 0) break;
    const rowTagNext = xml[rowStart + 4];
    if (rowTagNext !== ">" && rowTagNext !== " " && rowTagNext !== "/") {
      cursor = rowStart + 4;
      continue;
    }
    const rowGt = xml.indexOf(">", rowStart);
    if (rowGt < 0) break;
    if (xml[rowGt - 1] === "/") {
      cursor = rowGt + 1;
      continue;
    }
    const rowEnd = xml.indexOf("</row>", rowGt);
    if (rowEnd < 0) break;
    const cells: string[] = [];
    let cellCursor = rowGt + 1;
    let nextColumn = 0;
    let any = false;
    while (cellCursor < rowEnd) {
      const cellStart = xml.indexOf("<c", cellCursor);
      if (cellStart < 0 || cellStart >= rowEnd) break;
      const cellNext = xml[cellStart + 2];
      if (cellNext !== ">" && cellNext !== " " && cellNext !== "/") {
        cellCursor = cellStart + 2;
        continue;
      }
      const tagEnd = xml.indexOf(">", cellStart);
      if (tagEnd < 0 || tagEnd >= rowEnd) break;
      const open = xml.slice(cellStart, tagEnd + 1);
      let inner = "";
      if (xml[tagEnd - 1] === "/") {
        cellCursor = tagEnd + 1;
      } else {
        const innerEnd = xml.indexOf("</c>", tagEnd);
        if (innerEnd < 0 || innerEnd > rowEnd) break;
        inner = xml.slice(tagEnd + 1, innerEnd);
        cellCursor = innerEnd + 4;
      }
      const ref = attr(open, "r");
      const index = ref ? columnIndex(ref) : nextColumn;
      nextColumn = index + 1;
      if (index < 0 || index > 80) continue;
      const value = cellText(inner, attr(open, "t"), attr(open, "s"), strings, dateStyles).trim();
      while (cells.length <= index) cells.push("");
      cells[index] = value;
      if (value) any = true;
    }
    if (any) rows.push(cells);
    cursor = rowEnd + 6;
  }
  return rows;
}

export function readWorkbook(data: Uint8Array, wantedSheets?: string[]): Map<string, string[][]> {
  if (data.byteLength < 4 || data[0] !== 0x50 || data[1] !== 0x4b) {
    throw new WorkbookError("This file is not an Excel .xlsx workbook.");
  }
  let entries: Record<string, Uint8Array>;
  try {
    entries = unzipSync(data);
  } catch {
    throw new WorkbookError("This file is not a readable Excel workbook.");
  }
  const files = new Map<string, Uint8Array>();
  for (const [name, bytes] of Object.entries(entries)) {
    files.set(name.replace(/^\/+/, "").toLowerCase(), bytes);
  }
  const decode = (name: string) => {
    const bytes = files.get(name.toLowerCase());
    return bytes ? new TextDecoder().decode(bytes) : "";
  };
  const workbookXml = decode("xl/workbook.xml");
  if (!workbookXml) throw new WorkbookError("This file is not a readable Excel workbook.");
  const relsXml = decode("xl/_rels/workbook.xml.rels");
  const targets = new Map<string, string>();
  for (const tag of relsXml.match(/<Relationship\b[^>]*>/g) ?? []) {
    const id = attr(tag, "Id");
    const target = attr(tag, "Target");
    if (id && target) targets.set(id, joinPath("xl/workbook.xml", target));
  }
  const strings = sharedStrings(decode("xl/sharedStrings.xml"));
  const dateStyles = dateStyleIndexes(decode("xl/styles.xml"));
  const wanted = wantedSheets?.map((name) => name.toLowerCase());
  const sheets = new Map<string, string[][]>();
  for (const tag of workbookXml.match(/<sheet\b[^>]*>/g) ?? []) {
    const name = attr(tag, "name");
    if (!name) continue;
    if (wanted && !wanted.includes(name.toLowerCase())) continue;
    const id = attr(tag, "r:id");
    const path = targets.get(id);
    if (!path) continue;
    const xml = decode(path);
    if (!xml) continue;
    sheets.set(name, sheetGrid(xml, strings, dateStyles));
  }
  return sheets;
}

export function sheetByName(sheets: Map<string, string[][]>, name: string): string[][] | null {
  const wanted = name.toLowerCase();
  for (const [sheetName, rows] of sheets) {
    if (sheetName.toLowerCase() === wanted) return rows;
  }
  return null;
}
