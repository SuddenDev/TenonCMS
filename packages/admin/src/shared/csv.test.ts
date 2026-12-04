import { expect, it } from "vitest";
import { buildCsv, csvCell, csvSeparator } from "./csv";

it("quotes fields with a comma, a quote or a line break", () => {
  expect(csvCell("a,b")).toBe('"a,b"');
  expect(csvCell('say "hi"')).toBe('"say ""hi"""');
  expect(csvCell("one\ntwo")).toBe('"one\ntwo"');
  expect(csvCell("plain")).toBe("plain");
});

it("writes empty values as empty fields", () => {
  expect(csvCell(null)).toBe("");
  expect(csvCell(undefined)).toBe("");
});

it.each(["=1+1", "+49 170", "-2", "@SUM(A1)", "\tx", "\rx"])(
  "prefixes %j so a spreadsheet does not run it",
  (text) => {
    expect(csvCell(text).replace(/^"/, "")).toMatch(/^'/);
  },
);

it("keeps the sign of a number", () => {
  expect(csvCell(-5)).toBe("-5");
});

it("quotes a guarded field that also needs quotes", () => {
  expect(csvCell('=HYPERLINK("x","y")')).toBe(`"'=HYPERLINK(""x"",""y"")"`);
});

it("starts with a byte order mark and ends lines with CRLF", () => {
  const csv = buildCsv([
    ["Name", "Note"],
    ["Ana", "a,b"],
  ]);
  expect(csv.startsWith("﻿")).toBe(true);
  expect(csv.slice(1)).toBe('Name,Note\r\nAna,"a,b"\r\n');
});

it("separates with a semicolon and quotes fields that hold one", () => {
  const csv = buildCsv(
    [
      ["Name", "Note"],
      ["a;b", "a,b"],
    ],
    ";",
  );
  expect(csv.slice(1)).toBe('Name;Note\r\n"a;b";a,b\r\n');
});

it("takes any one character as the separator", () => {
  expect(csvSeparator(";")).toBe(";");
  expect(csvSeparator("\t")).toBe("\t");
});

it.each(["", ";;", '"', "\n", null])("falls back to the comma for %j", (value) => {
  expect(csvSeparator(value)).toBe(",");
});

it("builds a file with the comma when the separator would break it", () => {
  expect(buildCsv([["a", "b"]], '"').slice(1)).toBe("a,b\r\n");
});
