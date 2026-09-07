/** Mirrors backend/src/entities/Document.ts. */
export interface CreanceDocument {
  id: string;
  creanceId: string;
  filerPath: string;
  originalFilename: string;
  contentType: string;
  size: number;
  uploadedByUserId: string | null;
  uploadedBy: {
    id: string;
    username: string;
  } | null;
  createdAt: string;
}
