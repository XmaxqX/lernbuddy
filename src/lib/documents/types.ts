export const MAX_FILE_BYTES = 25 * 1024 * 1024;
export const MAX_PAGES = 500;
/** Reading a page with a vision model costs money, so long scans are cut off with a notice. */
export const MAX_VISION_PAGES = 60;

/** File extension -> MIME type stored with the upload. Phones often send HEIC without a type. */
export const FILE_TYPES = {
  pdf: "application/pdf",
  docx: "application/vnd.openxmlformats-officedocument.wordprocessingml.document",
  pptx: "application/vnd.openxmlformats-officedocument.presentationml.presentation",
  txt: "text/plain",
  md: "text/markdown",
  jpg: "image/jpeg",
  jpeg: "image/jpeg",
  png: "image/png",
  webp: "image/webp",
  heic: "image/heic",
  heif: "image/heif",
} as const;

export type FileExtension = keyof typeof FILE_TYPES;
export type FileMime = (typeof FILE_TYPES)[FileExtension];

export const ACCEPT_DOCUMENTS = Object.entries(FILE_TYPES)
  .flatMap(([extension, mime]) => [`.${extension}`, mime])
  .join(",");
export const ACCEPT_IMAGES = "image/jpeg,image/png,image/webp,image/heic,image/heif,.heic,.heif";

export function fileExtension(name: string): FileExtension | null {
  const extension = name.split(".").pop()?.toLowerCase() ?? "";
  return extension in FILE_TYPES ? (extension as FileExtension) : null;
}

export function isImageMime(mime: string): boolean {
  return mime.startsWith("image/");
}

/** Reasons a document can't be read. Each has a sentence in the messages (library.error_*). */
export type DocumentProblem =
  | "password"
  | "corrupt"
  | "no_text"
  | "too_long"
  | "wrong_type"
  | "reading_failed"
  | "missing_file";

export class DocumentError extends Error {
  constructor(
    readonly code: DocumentProblem,
    options?: { cause?: unknown },
  ) {
    super(code, options);
    this.name = "DocumentError";
  }
}

export interface ParsedPage {
  /** Page or slide number; null where the format has none (DOCX, text files, photos). */
  page: number | null;
  /** Plain text. Headings start with "# ". */
  text: string;
}

export interface ParsedDocument {
  pages: ParsedPage[];
  pageCount: number | null;
  /** True if a long scan was only read up to MAX_VISION_PAGES. */
  truncated: boolean;
}
