// Speaks to an MCP endpoint that lists its calls behind search_tools as though each call were its own tool: a list
// comes from search_tools, and a call runs through run_read_tool when it only reads, else run_tool.

type Send = (method: string, params?: unknown) => Promise<Record<string, unknown>>;
type Found = { name: string; description: string; reads_only: boolean };

export function through_search(send: Send): Send {
  let reads: Map<string, boolean> | null = null;
  const search = async (): Promise<Found[]> => {
    const result = await send("tools/call", { name: "search_tools", arguments: {} });
    const { tools } = JSON.parse((result.content as { text: string }[])[0]!.text) as { tools: Found[] };
    reads = new Map(tools.map((tool) => [tool.name, tool.reads_only]));
    return tools;
  };
  return async (method, params) => {
    if (method === "tools/list") return { tools: (await search()).map((tool) => ({ name: tool.name, description: tool.description, annotations: { readOnlyHint: tool.reads_only } })) };
    if (method !== "tools/call") return send(method, params);
    const { name, arguments: args = {} } = params as { name: string; arguments?: unknown };
    const only_reads = (reads ?? new Map()).get(name) ?? (await search(), reads!.get(name));
    return send("tools/call", { name: only_reads ? "run_read_tool" : "run_tool", arguments: { name, arguments: args } });
  };
}
