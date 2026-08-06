import axios from "axios";
import { env } from "./env.js";

/**
 * The single client for the SeaweedFS filer — callers pass filer paths only
 * ("/creances/<id>/documents/...") so no module assembles storage URLs by hand
 * (rule 31). Non-2xx responses are translated by the files service, and body
 * size limits are lifted here because uploads are already capped at the edge by
 * the multer file-size limit.
 */
export const seaweed = axios.create({
  baseURL: env.SEAWEED_FILER_URL,
  timeout: env.SEAWEED_TIMEOUT_MS,
  maxBodyLength: Infinity,
  maxContentLength: Infinity,
});
