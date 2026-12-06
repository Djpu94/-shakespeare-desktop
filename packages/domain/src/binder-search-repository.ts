import type {
  BinderSearchRequest,
  BinderSearchResult,
} from "@shakespeare/shared";

export interface BinderSearchRepository {
  search(input: BinderSearchRequest): BinderSearchResult[];
}
