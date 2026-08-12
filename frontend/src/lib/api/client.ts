import axios, { type AxiosError } from "axios";
import { ApiError, type ApiErrorPayload, type ApiSuccessResponse, type Paginated } from "@/types/api";
import { clearSession } from "@/lib/auth/session";

const API_URL = process.env.NEXT_PUBLIC_API_URL;

if (!API_URL) {
  throw new Error(
    "NEXT_PUBLIC_API_URL is not set — copy .env.local.example to .env.local and point it at the backend.",
  );
}

export const apiClient = axios.create({
  baseURL: API_URL,
  withCredentials: true,
});

let onUnauthorized: (() => void) | null = null;

/** Registered once by the app shell so a 401 anywhere clears the session cache and redirects. */
export const registerUnauthorizedHandler = (handler: () => void) => {
  onUnauthorized = handler;
};

apiClient.interceptors.response.use(
  (response) => response,
  (error: AxiosError<ApiErrorPayload>) => {
    const status = error.response?.status ?? 0;
    const payload = error.response?.data;

    if (status === 401) {
      clearSession();
      onUnauthorized?.();
    }

    throw new ApiError(
      payload?.message ?? error.message ?? "Something went wrong. Please try again.",
      status,
      payload?.requestId,
    );
  },
);

/** Unwraps the backend's { success, data } envelope (rule 10) — call sites never see the envelope. */
export const unwrap = <T>(response: { data: ApiSuccessResponse<T> }): T => response.data.data;

/** Same, plus the pagination block for paginated list endpoints. */
export const unwrapPaginated = <T>(response: { data: ApiSuccessResponse<T[]> }): Paginated<T> => {
  if (!response.data.pagination) {
    throw new Error("Expected a paginated response but no pagination block was present.");
  }
  return { items: response.data.data, pagination: response.data.pagination };
};
