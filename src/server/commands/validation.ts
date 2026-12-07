import path from "node:path";
import { z } from "zod";
import {
  REVIEW_CLIENTS,
  REVIEW_IMAGE_TYPES,
  REVIEW_LIMITS,
} from "../../shared/review.js";
import type { RpcMethod, RpcParams } from "../../shared/rpc-contract.js";
import { ROUTING_LIMITS } from "../workspace-state.js";
import { CommandError } from "./errors.js";

const id = z.string().min(1);
const workspaceId = id;
const instanceId = id.optional();
const ids = z.array(id);
const name = z.string().trim().min(1).max(100);
const empty = z.strictObject({});
const reviewBody = z.string().trim().min(1).max(REVIEW_LIMITS.bodyLength);
const session = z.string().trim().min(1).max(100);
const author = z.discriminatedUnion("kind", [
  z.strictObject({ kind: z.literal("user") }),
  z.strictObject({
    kind: z.literal("llm"),
    session: session.optional(),
    client: z.enum(REVIEW_CLIENTS).optional(),
  }),
]);
const context = z.string().max(REVIEW_LIMITS.contextLength);
const anchor = z
  .strictObject({
    exact: z.string().min(1).max(REVIEW_LIMITS.anchorTextLength),
    prefix: context,
    suffix: context,
  })
  .nullable();
const attachments = z
  .array(
    z.strictObject({
      name: z.string().trim().min(1).max(200),
      type: z.enum(REVIEW_IMAGE_TYPES),
      data: z.base64(),
    }),
  )
  .max(REVIEW_LIMITS.attachmentsPerComment)
  .optional();
const absolutePath = z
  .string()
  .min(1)
  .refine((value) => path.isAbsolute(value), {
    message: "Use an absolute path",
  });
// 件数の上限は重複を除いた後の紐づけに対してストアで確かめるため、ここでは 1 回の指定の大きさだけを抑える
const directoryList = z
  .array(absolutePath.max(ROUTING_LIMITS.directoryLength))
  .max(ROUTING_LIMITS.directoriesPerWorkspace * 2)
  .optional();
const guards = { instanceId };
const schemas = {
  "server.health": empty,
  "server.shutdown": z.strictObject(guards),
  "session.get": z.strictObject(guards),
  "session.add": z.strictObject({
    ...guards,
    paths: z.array(z.string().min(1)),
    workspaceId,
  }),
  "session.setFavorite": z.strictObject({
    ...guards,
    id,
    favorite: z.boolean(),
    workspaceId,
  }),
  "session.reorder": z.strictObject({ ...guards, ids, workspaceId }),
  "session.reorderFavorites": z.strictObject({ ...guards, ids, workspaceId }),
  "session.removeMany": z.strictObject({
    ...guards,
    ids: ids.min(1).refine((values) => new Set(values).size === values.length),
    workspaceId,
  }),
  "session.remove": z.strictObject({ ...guards, id, workspaceId }),
  "session.clear": z.strictObject({ ...guards, workspaceId }),
  "session.export": z.strictObject({ ...guards, workspaceId }),
  "session.import": z.strictObject({
    ...guards,
    exchange: z.unknown(),
    mode: z.enum(["replace", "merge"]).optional(),
    instanceId,
    workspaceId,
  }),
  "session.pickFiles": z.strictObject({
    ...guards,
    instanceId: id,
    workspaceId,
  }),
  "session.pickDirectory": z.strictObject({
    ...guards,
    instanceId: id,
    mode: z.enum(["direct", "recursive"]),
    workspaceId,
  }),
  "workspaces.list": z.strictObject(guards),
  "workspaces.get": z.strictObject({ ...guards, id }),
  "workspaces.create": z.strictObject({ ...guards, name }),
  "workspaces.activate": z.strictObject({ ...guards, id }),
  "workspaces.rename": z.strictObject({ ...guards, id, name }),
  "workspaces.delete": z.strictObject({ ...guards, id }),
  "routing.get": z.strictObject(guards),
  "routing.setGuide": z.strictObject({
    ...guards,
    guide: z.string().max(ROUTING_LIMITS.guideLength).nullable(),
  }),
  "routing.setWorkspace": z
    .strictObject({
      ...guards,
      workspaceId,
      description: z
        .string()
        .max(ROUTING_LIMITS.descriptionLength)
        .nullable()
        .optional(),
      directories: directoryList,
      addDirectories: directoryList,
      removeDirectories: directoryList,
    })
    .refine(
      (value) =>
        value.description !== undefined ||
        value.directories !== undefined ||
        value.addDirectories !== undefined ||
        value.removeDirectories !== undefined,
      {
        message:
          "Set description, directories, addDirectories, or removeDirectories",
      },
    ),
  "routing.add": z.strictObject({
    ...guards,
    paths: z.array(absolutePath).min(1),
    workingDirectory: absolutePath.optional(),
  }),
  "agentContext.get": z.strictObject(guards),
  "agentContext.set": z.strictObject({
    ...guards,
    activeEntryId: id.nullable(),
    view: z.enum(["preview", "search", "docs"]),
    workspaceId,
  }),
  "markdown.setTask": z.strictObject({
    ...guards,
    workspaceId,
    id,
    index: z.number().int().min(0),
    checked: z.boolean(),
    revision: id,
  }),
  "review.list": z.strictObject({ ...guards, workspaceId, entryId: id }),
  "review.create": z.strictObject({
    ...guards,
    workspaceId,
    entryId: id,
    anchor,
    author,
    body: reviewBody,
    attachments,
  }),
  "review.get": z.strictObject({ ...guards, threadId: id }),
  "review.reply": z.strictObject({
    ...guards,
    threadId: id,
    author,
    body: reviewBody,
    attachments,
    quote: z
      .string()
      .trim()
      .min(1)
      .max(REVIEW_LIMITS.anchorTextLength)
      .optional(),
  }),
  "review.relink": z.strictObject({
    ...guards,
    links: z
      .array(
        z.union([
          z.strictObject({
            threadId: id,
            quote: z.string().trim().min(1).max(REVIEW_LIMITS.anchorTextLength),
          }),
          z.strictObject({ threadId: id, detach: z.literal(true) }),
        ]),
      )
      .min(1)
      .max(REVIEW_LIMITS.linksPerRequest),
  }),
  "review.resolve": z.strictObject({
    ...guards,
    threadId: id,
    resolved: z.boolean(),
  }),
  "review.request": z.strictObject({ ...guards, workspaceId, entryId: id }),
  "review.start": z.strictObject({
    ...guards,
    workspaceId,
    entryId: id,
    session,
    client: z.enum(REVIEW_CLIENTS).optional(),
  }),
  "review.finish": z.strictObject({ ...guards, reviewId: id }),
  "review.states": z.strictObject(guards),
  "review.take": z.strictObject({
    ...guards,
    session,
    entryId: id.optional(),
  }),
  "viewer.show": z.strictObject({ ...guards, workspaceId, entryId: id }),
  "search.query": z.strictObject({
    ...guards,
    query: z.string(),
    workspaceId: workspaceId.optional(),
  }),
} satisfies Record<RpcMethod, z.ZodType>;
/**
 * Validates command names using own-property membership.
 * @param value - Requested method name
 * @returns Whether a supported method exists
 * @throws Never
 */
export function isCommandMethod(value: string): value is RpcMethod {
  return Object.hasOwn(schemas, value);
}
/**
 * Validates named parameters for any command entry point.
 * @param method - Known command name
 * @param params - Untrusted parameters
 * @returns Typed normalized parameters
 * @throws CommandError when parameters are invalid
 */
export function commandParams<M extends RpcMethod>(
  method: M,
  params: unknown,
): RpcParams<M> {
  const result = schemas[method].safeParse(params);
  if (!result.success)
    throw new CommandError(-32602, "Invalid params", {
      issues: result.error.issues.map((issue) => ({
        path: issue.path,
        message: issue.message,
      })),
    });
  return result.data as RpcParams<M>;
}
