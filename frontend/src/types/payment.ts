export type PaymentImportStatus = "SUCCESS" | "PARTIAL" | "FAILED";

export interface PaymentImportResult {
  importId: string;
  filename: string;
  fileDate: string;
  status: PaymentImportStatus;
  recordsProcessed: number;
  recordsImported: number;
  recordsUnmatched: number;
  recordsFailed: number;
  recordsWithoutActiveCreance: number;
}

export interface PaymentListItem {
  id: string;
  amount: string;
  paymentDate: string;
  numSerie: string | null;
  codCaisse: string | null;
  numDoc: string | null;
  paymentMethod: string | null;
  paymentImportId: string | null;
  creanceId: string | null;
  creanceReference: string | null;
  creanceCardNum: string | null;
  importedAt: string;
  createdAt: string;
}
