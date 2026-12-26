/**
 * كتابة وقراءة CSV بلا مكتبة.
 * - الكتابة: UTF-8 مع BOM (إكسل يقرأ العربي صحيحًا)، سطور CRLF، وكل خانة تبدأ بـ = + - @ أو تاب/رجوع
 *   تُسبق بفاصلة عليا حتى لا ينفّذها إكسل كمعادلة (CSV injection).
 * - القراءة: اقتباس مزدوج، سطور داخل الخانة، CRLF/LF، فاصل , أو ; أو تاب، وحدود حجم. الملف الفاسد يرجع خطأ لا تخمينًا.
 */

export const CSV_BOM = "\uFEFF";
const FORMULA_START = /^[=+\-@\t\r]/;

/** يحيّد خانة قد تُفسَّر معادلة. الأرقام السالبة الصرفة تبقى كما هي. */
export function neutralizeCell(value: string): string {
  if (!FORMULA_START.test(value)) return value;
  if (/^-?\d+(\.\d+)?$/.test(value)) return value;
  return `'${value}`;
}

function quote(value: string): string {
  return /[",\r\n;\t]/.test(value) || value !== value.trim() ? `"${value.replace(/"/g, '""')}"` : value;
}

export type CsvCell = string | number | null | undefined;

export function toCsv(rows: readonly (readonly CsvCell[])[]): string {
  const lines = rows.map((row) =>
    row
      .map((cell) => {
        if (cell === null || cell === undefined) return "";
        if (typeof cell === "number") return Number.isFinite(cell) ? String(cell) : "";
        return quote(neutralizeCell(cell));
      })
      .join(","),
  );
  return CSV_BOM + lines.join("\r\n") + "\r\n";
}

export type CsvErrorCode = "too_large" | "too_many_rows" | "too_many_columns" | "unterminated_quote" | "empty" | "binary";

export class CsvError extends Error {
  constructor(
    public readonly code: CsvErrorCode,
    public readonly line?: number,
  ) {
    super(`csv: ${code}`);
    this.name = "CsvError";
  }
}

export interface CsvLimits {
  maxBytes?: number;
  maxRows?: number;
  maxColumns?: number;
  maxCell?: number;
}

export const CSV_LIMITS = { maxBytes: 5 * 1024 * 1024, maxRows: 20_000, maxColumns: 40, maxCell: 2_000 } as const;

export type Delimiter = "," | ";" | "\t";

/** الفاصل الأكثر تكرارًا في أول سطر خارج الاقتباس. */
export function detectDelimiter(text: string): Delimiter {
  const counts: Record<Delimiter, number> = { ",": 0, ";": 0, "\t": 0 };
  let quoted = false;
  for (let i = 0; i < text.length; i++) {
    const c = text[i];
    if (c === '"') quoted = !quoted;
    else if (!quoted && (c === "\n" || c === "\r")) break;
    else if (!quoted && (c === "," || c === ";" || c === "\t")) counts[c]++;
  }
  if (counts[";"] > counts[","] && counts[";"] >= counts["\t"]) return ";";
  if (counts["\t"] > counts[","]) return "\t";
  return ",";
}

export interface ParsedCsv {
  delimiter: Delimiter;
  rows: string[][];
}

export function parseCsv(input: string, limits: CsvLimits = {}): ParsedCsv {
  const max = { ...CSV_LIMITS, ...limits };
  if (input.length > max.maxBytes) throw new CsvError("too_large");
  if (input.includes("\u0000")) throw new CsvError("binary");
  const text = input.startsWith(CSV_BOM) ? input.slice(1) : input;
  const delimiter = detectDelimiter(text);
  const rows: string[][] = [];
  let row: string[] = [];
  let cell = "";
  let quoted = false;
  let line = 1;
  let quoteLine = 1;
  const pushCell = () => {
    if (row.length >= max.maxColumns) throw new CsvError("too_many_columns", line);
    row.push(cell.length > max.maxCell ? cell.slice(0, max.maxCell) : cell);
    cell = "";
  };
  const pushRow = () => {
    pushCell();
    if (row.some((c) => c.trim() !== "")) {
      if (rows.length >= max.maxRows) throw new CsvError("too_many_rows", line);
      rows.push(row);
    }
    row = [];
  };
  for (let i = 0; i < text.length; i++) {
    const c = text[i];
    if (quoted) {
      if (c === '"') {
        if (text[i + 1] === '"') {
          cell += '"';
          i++;
        } else quoted = false;
      } else {
        if (c === "\n") line++;
        cell += c;
      }
      continue;
    }
    if (c === '"' && cell === "") {
      quoted = true;
      quoteLine = line;
    } else if (c === delimiter) pushCell();
    else if (c === "\r") {
      if (text[i + 1] === "\n") i++;
      pushRow();
      line++;
    } else if (c === "\n") {
      pushRow();
      line++;
    } else cell += c;
  }
  if (quoted) throw new CsvError("unterminated_quote", quoteLine);
  if (cell !== "" || row.length > 0) pushRow();
  if (rows.length === 0) throw new CsvError("empty");
  return { delimiter, rows };
}
