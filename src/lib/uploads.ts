export const MAX_INVOICE_BYTES = 12 * 1024 * 1024;
export const MAX_QC_PHOTO_BYTES = 8 * 1024 * 1024;

export type SafeUpload = {
  name: string;
  mime: "application/pdf" | "image/jpeg" | "image/png" | "image/webp";
  bytes: Buffer;
};

function startsWith(bytes: Buffer, signature: number[]): boolean {
  return signature.every((value, index) => bytes[index] === value);
}

export function sniffUploadMime(bytes: Buffer): SafeUpload["mime"] | null {
  if (bytes.length >= 5 && bytes.subarray(0, 5).toString("latin1") === "%PDF-") {
    return "application/pdf";
  }
  if (bytes.length >= 3 && startsWith(bytes, [0xff, 0xd8, 0xff])) {
    return "image/jpeg";
  }
  if (
    bytes.length >= 8 &&
    startsWith(bytes, [0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a])
  ) {
    return "image/png";
  }
  if (
    bytes.length >= 12 &&
    bytes.subarray(0, 4).toString("latin1") === "RIFF" &&
    bytes.subarray(8, 12).toString("latin1") === "WEBP"
  ) {
    return "image/webp";
  }
  return null;
}

export function safeDownloadName(name: string, fallback: string): string {
  const cleaned = name.replace(/[^A-Za-z0-9._-]+/g, "_").replace(/^_+|_+$/g, "");
  return cleaned || fallback;
}

function coerceBytes(value: unknown): Buffer | null {
  if (Buffer.isBuffer(value)) return value;
  if (value instanceof Uint8Array) return Buffer.from(value);
  if (Array.isArray(value) && value.every((item) => typeof item === "number")) {
    return Buffer.from(value);
  }
  if (
    value &&
    typeof value === "object" &&
    "data" in value &&
    Array.isArray((value as { data: unknown }).data)
  ) {
    const data = (value as { data: unknown[] }).data;
    if (data.every((item) => typeof item === "number")) {
      return Buffer.from(data as number[]);
    }
  }
  return null;
}

export function readSafeUpload(
  file: { name?: string | null },
  bytes: Buffer,
  options: { maxBytes: number; allowPdf: boolean },
): SafeUpload {
  if (bytes.length === 0) {
    throw Object.assign(new Error("Uploaded file is empty"), { status: 400 });
  }
  if (bytes.length > options.maxBytes) {
    throw Object.assign(
      new Error(`File too large (max ${Math.round(options.maxBytes / (1024 * 1024))} MB)`),
      { status: 400 },
    );
  }
  const mime = sniffUploadMime(bytes);
  if (!mime || (!options.allowPdf && mime === "application/pdf")) {
    throw Object.assign(
      new Error(
        options.allowPdf
          ? "Only PDF, JPEG, PNG, or WEBP files are allowed"
          : "Only JPEG, PNG, or WEBP photos are allowed",
      ),
      { status: 400 },
    );
  }
  return {
    name: safeDownloadName(file.name ?? "", mime === "application/pdf" ? "invoice.pdf" : "photo"),
    mime,
    bytes,
  };
}

export function normalizeStoredUpload(
  file: { name?: string | null; mime?: string | null; bytes?: unknown } | null | undefined,
  options: { maxBytes: number; allowPdf: boolean },
): SafeUpload | null {
  if (!file) return null;
  const bytes = coerceBytes(file.bytes);
  if (!bytes) {
    throw Object.assign(new Error("Uploaded file is missing or unreadable"), { status: 400 });
  }
  return readSafeUpload(file, bytes, options);
}

export function safeFileResponse(
  bytes: Buffer,
  storedName: string | null,
  fallbackName: string,
): Response {
  const mime = sniffUploadMime(bytes);
  const filename = safeDownloadName(storedName ?? "", fallbackName);
  if (!mime) {
    return new Response(new Uint8Array(bytes), {
      headers: {
        "content-type": "application/octet-stream",
        "content-disposition": `attachment; filename="${filename}"`,
        "x-content-type-options": "nosniff",
        "cache-control": "private, no-store",
      },
    });
  }
  const inline = mime === "application/pdf" || mime.startsWith("image/");
  return new Response(new Uint8Array(bytes), {
    headers: {
      "content-type": mime,
      "content-disposition": `${inline ? "inline" : "attachment"}; filename="${filename}"`,
      "x-content-type-options": "nosniff",
      "cache-control": "private, no-store",
    },
  });
}
