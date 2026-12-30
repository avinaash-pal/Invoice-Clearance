import { sql } from "./db";
import { newId } from "./ids";

export const OCR_WINDOW_MS = 10 * 60 * 1000;
export const OCR_MAX_PER_WINDOW = 8;

const inFlight = new Set<string>();

export async function beginOcrJob(viewerSub: string): Promise<() => Promise<void>> {
  if (inFlight.has(viewerSub)) {
    throw Object.assign(new Error("An invoice scan is already running. Wait for it to finish."), {
      status: 429,
    });
  }
  const since = new Date(Date.now() - OCR_WINDOW_MS).toISOString();
  const recent = await sql<{ n: string }>(
    `select count(*)::text as n from ocr_usage
     where viewer_sub = $1 and created_at >= $2::timestamptz`,
    [viewerSub, since],
  );
  if (Number(recent[0]?.n ?? 0) >= OCR_MAX_PER_WINDOW) {
    throw Object.assign(
      new Error("Too many invoice scans. Try again in a few minutes."),
      { status: 429 },
    );
  }
  inFlight.add(viewerSub);
  const id = newId("ocr");
  await sql(`insert into ocr_usage (id, viewer_sub) values ($1, $2)`, [id, viewerSub]);
  return async () => {
    inFlight.delete(viewerSub);
  };
}
