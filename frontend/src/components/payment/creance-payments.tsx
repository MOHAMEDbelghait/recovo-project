"use client";

import { PaymentList } from "@/components/payment/payment-list";
import { listCreancePayments } from "@/lib/api/payments";

interface CreancePaymentsProps {
  creanceId: string;
}

export const CreancePayments = ({ creanceId }: CreancePaymentsProps) => (
  <PaymentList
    queryKey={["creance-payments", creanceId]}
    queryFn={(query) => listCreancePayments(creanceId, query)}
    showCreance={false}
    storageKey="creance-payments"
  />
);
