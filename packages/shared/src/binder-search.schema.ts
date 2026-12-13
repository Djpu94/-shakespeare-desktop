import { z } from "zod";
import {
  BinderNodeIdSchema,
  BinderNodeKindSchema,
} from "./binder-node.schema.js";
import { ProjectIdSchema } from "./project.schema.js";

export const MAX_BINDER_SEARCH_QUERY_LENGTH = 200;
export const MAX_BINDER_SEARCH_RESULTS = 50;

/**
 * Private-use markers wrapping matched terms in `excerpt`. They are stripped
 * from indexed text, so the renderer can split on them and render every
 * segment as plain text (never as HTML).
 */
export const SEARCH_HIGHLIGHT_START = "\uE000";
export const SEARCH_HIGHLIGHT_END = "\uE001";

export const BinderSearchRequestSchema = z
  .object({
    projectId: ProjectIdSchema,
    query: z.string().max(MAX_BINDER_SEARCH_QUERY_LENGTH),
  })
  .strict();

export const BinderSearchResultSchema = z
  .object({
    nodeId: BinderNodeIdSchema,
    kind: BinderNodeKindSchema,
    title: z.string(),
    excerpt: z.string(),
  })
  .strict();

export const BinderSearchResultListSchema = z.array(BinderSearchResultSchema);

export type BinderSearchRequest = z.infer<typeof BinderSearchRequestSchema>;
export type BinderSearchResult = z.infer<typeof BinderSearchResultSchema>;
