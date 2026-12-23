import { readdirSync, readFileSync } from "node:fs";
import { resolve } from "node:path";
import { expect, test } from "vitest";

const directory = resolve("src/web");
const files = readdirSync(directory).filter((name) => name.endsWith(".css"));

test.each(files)("%s の文字の大きさは変数で指定する", (name) => {
  const css = readFileSync(resolve(directory, name), "utf8");
  const sizes = [...css.matchAll(/font-size:\s*([^;]+);/g)].map(
    ([, value]) => value,
  );
  expect(
    sizes.filter((value) => !/^var\(--font-size-\d+\)$/.test(value)),
  ).toEqual([]);
});
