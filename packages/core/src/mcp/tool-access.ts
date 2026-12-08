/** Every tool of `/mcp`. A role's list in `mcp.roles` names them. */
export const MCP_TOOL_NAMES = [
  "get_schema",
  "find_documents",
  "get_document",
  "create_document",
  "update_document",
  "publish_document",
  "unpublish_document",
  "schedule_document",
  "delete_document",
  "get_global",
  "set_global",
  "publish_global",
  "unpublish_global",
  "schedule_global",
  "create_upload",
  "complete_upload",
  "upload_from_url",
] as const;

/** The name of a tool of `/mcp`. */
export type McpToolName = (typeof MCP_TOOL_NAMES)[number];

/** The `mcp` option of `defineCms()`. */
export type McpOptions = {
  /**
   * The tools each role MAY call, keyed by role name. `true` gives every tool. A list gives those tools and
   * `get_schema`. `false`, an empty list or a role left out gives none: `/mcp` answers `403` and the user cannot
   * create an agent token. Without `roles`, every role gets every tool. Access rules still apply to each call.
   */
  roles?: Record<string, boolean | McpToolName[]>;
};

/**
 * Whether a user with `role` MAY call `tool`. A user without a role counts as `editor`, like in access rules.
 * The role is read at each request, so a role change counts at once.
 */
export function canCallTool(options: McpOptions, role: string | null | undefined, tool: string) {
  if (!options.roles) return true;
  const name = role ?? "editor";
  const allowed = Object.hasOwn(options.roles, name) ? options.roles[name] : false;
  if (allowed === true) return true;
  if (!allowed || allowed.length === 0) return false;
  return tool === "get_schema" || (allowed as readonly string[]).includes(tool);
}

/** Whether a user with `role` MAY use the agent tools at all: `/mcp`, agent tokens and OAuth agents. */
export const canUseAgentTools = (options: McpOptions, role: string | null | undefined) =>
  canCallTool(options, role, "get_schema");

/**
 * Checks `roles` at startup.
 * @throws For an unknown role or tool, and for one of `create_upload` and `complete_upload` without the other.
 */
export function checkMcpOptions({ roles }: McpOptions, known: Set<string>) {
  for (const [role, allowed] of Object.entries(roles ?? {})) {
    if (!known.has(role)) throw new Error(`tenoncms: mcp.roles names unknown role "${role}"`);
    if (!Array.isArray(allowed)) continue;
    for (const tool of allowed)
      if (!(MCP_TOOL_NAMES as readonly string[]).includes(tool))
        throw new Error(`tenoncms: mcp.roles.${role} names unknown tool "${tool}"`);
    if (allowed.includes("create_upload") !== allowed.includes("complete_upload"))
      throw new Error(
        `tenoncms: mcp.roles.${role} MUST list create_upload and complete_upload together`,
      );
  }
}
