import { test } from "node:test";
import assert from "node:assert/strict";
import { csvCell, csvObjects, parseCsv } from "../src/lib/csv.ts";

test("quotes, commas and line breaks inside quotes", () => {
  const rows = parseCsv('a,b,c\n1,"two, with comma","line\nbreak"\n"say ""hi""",,x\n');
  assert.deepEqual(rows, [
    ["a", "b", "c"],
    ["1", "two, with comma", "line\nbreak"],
    ['say "hi"', "", "x"],
  ]);
});

test("Excel BOM, CRLF and blank lines", () => {
  const { headers, records } = csvObjects("﻿Owner Phone,Rent\r\n9845012345,28000\r\n\r\n,\r\n");
  assert.deepEqual(headers, ["owner_phone", "rent"]);
  assert.deepEqual(records, [{ owner_phone: "9845012345", rent: "28000" }]);
});

test("writing cells", () => {
  assert.equal(csvCell("plain"), "plain");
  assert.equal(csvCell('a "b", c'), '"a ""b"", c"');
  assert.equal(csvCell(null), "");
});
