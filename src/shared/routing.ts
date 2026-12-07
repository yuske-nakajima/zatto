/** 振り分けの文字数と紐づけの上限。Commands の検証と MCP の入力で共用する。 */
export const ROUTING_LIMITS = {
  guideLength: 2000,
  descriptionLength: 1000,
  directoriesPerWorkspace: 50,
  directoryLength: 1000,
} as const;

/** 振り分け先を決めた根拠。 */
export const ROUTE_REASONS = [
  "directory",
  "workingDirectory",
  "selected",
] as const;
export type RouteReason = (typeof ROUTE_REASONS)[number];
