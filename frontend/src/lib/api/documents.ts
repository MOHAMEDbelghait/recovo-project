import { apiClient, unwrap, unwrapPaginated } from "@/lib/api/client";
import type { Paginated } from "@/types/api";
import type { CreanceDocument } from "@/types/document";

export const uploadCreanceDocument = async (creanceId: string, file: File): Promise<CreanceDocument> => {
  const formData = new FormData();
  formData.append("file", file);
  const response = await apiClient.post(`/creances/${creanceId}/documents`, formData, {
    headers: { "Content-Type": "multipart/form-data" },
  });
  return unwrap<CreanceDocument>(response);
};

export const listCreanceDocuments = async (
  creanceId: string,
  params?: { page?: number; limit?: number },
): Promise<Paginated<CreanceDocument>> => {
  const response = await apiClient.get(`/creances/${creanceId}/documents`, {
    params: { page: params?.page ?? 1, limit: params?.limit ?? 100 },
  });
  return unwrapPaginated<CreanceDocument>(response);
};

/** Builds a direct download URL — the backend streams the file with proper headers. */
export const creanceDocumentDownloadUrl = (creanceId: string, fileId: string, fileName?: string): string => {
  const base = process.env.NEXT_PUBLIC_API_URL;
  const suffix = fileName ? `/${encodeURIComponent(fileName)}` : "";
  return `${base}/creances/${creanceId}/documents/${fileId}${suffix}`;
};
