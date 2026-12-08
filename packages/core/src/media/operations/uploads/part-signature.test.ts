import { expect, it } from "vitest";
import { isSignedPart, signPart } from "./part-signature.ts";

const secret = "x".repeat(32);
const later = Date.now() + 60_000;

const params = async (id: string, n: number, exp: number) =>
  new URLSearchParams(await signPart(secret, id, n, exp));

it("accepts its own signature and refuses every changed value", async () => {
  const q = await params("u1", 2, later);
  const check = (id: string, n: number, exp = q.get("exp")!, sig = q.get("sig")!, key = secret) =>
    isSignedPart(key, id, n, exp, sig);

  expect(await check("u1", 2)).toBe(true);
  expect(await check("u2", 2)).toBe(false);
  expect(await check("u1", 3)).toBe(false);
  expect(await check("u1", 2, String(later + 1))).toBe(false);
  expect(await check("u1", 2, undefined, "00")).toBe(false);
  expect(await check("u1", 2, undefined, "not hex")).toBe(false);
  expect(await check("u1", 2, undefined, undefined, "y".repeat(32))).toBe(false);
});

it("refuses a signature after its time, and one without a time or a signature", async () => {
  const past = await params("u1", 1, Date.now() - 1);
  expect(await isSignedPart(secret, "u1", 1, past.get("exp")!, past.get("sig")!)).toBe(false);

  const q = await params("u1", 1, later);
  expect(await isSignedPart(secret, "u1", 1, undefined, q.get("sig")!)).toBe(false);
  expect(await isSignedPart(secret, "u1", 1, q.get("exp")!, undefined)).toBe(false);
});

it("signs the upload and the part apart, so their digits cannot move between them", async () => {
  const q = await params("u1", 12, later);
  expect(await isSignedPart(secret, "u11", 2, q.get("exp")!, q.get("sig")!)).toBe(false);
});
