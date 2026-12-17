import { describe, expect, it } from "vitest";
import { commentsIn, ratchet } from "../scripts/comments.mjs";

describe("comment ratchet", () => {
  it("no file has more comment lines than test/comments-baseline.json allows", () => {
    expect(ratchet().over, "move the why into docs/adr/ or the name, not a comment").toEqual([]);
  });

  it("the baseline is lowered when comments are removed", () => {
    expect(ratchet().under, "run: npm run comments:baseline").toEqual([]);
  });

  it("counts comments but not tool directives, strings or regexes", () => {
    const src = [
      "#!/usr/bin/env node",
      "// @ts-expect-error",
      "// eslint-disable-next-line",
      'const url = "http://x/*y*/";',
      "const re = /a\\/\\/b/;",
      "const t = `${a /* in */}//not`;",
      "// one",
      "// two",
      "f(); /* three */",
    ].join("\n");
    expect(commentsIn("x.ts", src).map((c) => [c.line, c.lines])).toEqual([
      [6, 1],
      [7, 2],
      [9, 1],
    ]);
    expect(commentsIn("x.py", 's = "#no"\nx = 1  # yes\n# noqa\n').map((c) => c.line)).toEqual([2]);
  });
});
