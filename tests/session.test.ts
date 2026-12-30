import { describe, expect, it } from "vitest";
import { sql } from "../src/lib/db";
import {
  HONOR_SYSTEM_TRIAL,
  readSignedSessionToken,
  requestIsHttps,
  signSessionToken,
} from "../src/lib/session";
import { beginOcrJob, OCR_MAX_PER_WINDOW } from "../src/lib/ocr-limit";

describe("honor-system trial session cookies", () => {
  it("documents the shared staff picker as the accepted trial model", () => {
    expect(HONOR_SYSTEM_TRIAL).toBe(true);
  });

  it("accepts a signed cookie only for the same Cursor identity", async () => {
    const token = await signSessionToken({
      staffId: "staff_admin",
      previewRole: null,
      sub: "user:dev",
    });
    await expect(readSignedSessionToken(token, "user:dev")).resolves.toMatchObject({
      staffId: "staff_admin",
      sub: "user:dev",
    });
    await expect(readSignedSessionToken(token, "user:other")).resolves.toBeNull();
    await expect(readSignedSessionToken("staff_admin", "user:dev")).resolves.toBeNull();
  });

  it("marks cookies Secure on HTTPS", () => {
    expect(requestIsHttps(new Request("https://invoice-clearance.example/api/session"))).toBe(
      true,
    );
    expect(requestIsHttps(new Request("http://127.0.0.1:3000/api/session"))).toBe(false);
    expect(
      requestIsHttps(
        new Request("http://invoice-clearance.example/api/session", {
          headers: { "x-forwarded-proto": "https" },
        }),
      ),
    ).toBe(true);
  });
});

describe("OCR rate limit", () => {
  it("caps repeated invoice scans for one viewer", async () => {
    const sub = `user:ocr-limit-${Date.now()}`;
    for (let i = 0; i < OCR_MAX_PER_WINDOW; i += 1) {
      const finish = await beginOcrJob(sub);
      await finish();
    }
    await expect(beginOcrJob(sub)).rejects.toThrow(/Too many invoice scans/);
    await sql(`delete from ocr_usage where viewer_sub = $1`, [sub]);
  });
});
