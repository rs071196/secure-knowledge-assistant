import type { CallToolResult } from "@modelcontextprotocol/sdk/types.js";

export const MCP_NOT_FOUND_MESSAGE = "Not found";

export function mcpJsonResult(payload: unknown): CallToolResult {
  return {
    content: [
      {
        type: "text",
        text: JSON.stringify(payload),
      },
    ],
  };
}

export function mcpNotFoundResult(): CallToolResult {
  return {
    isError: true,
    content: [
      {
        type: "text",
        text: JSON.stringify({ error: MCP_NOT_FOUND_MESSAGE }),
      },
    ],
  };
}

export function mcpToolError(message: string): CallToolResult {
  return {
    isError: true,
    content: [{ type: "text", text: JSON.stringify({ error: message }) }],
  };
}