import path from "node:path";
import { z } from "zod";

/** 絶対パスの文字列。Commands の検証と MCP の入力で共用する。 */
export const absolutePathSchema = z
  .string()
  .min(1)
  .refine((value) => path.isAbsolute(value), {
    message: "Use an absolute path",
  });
