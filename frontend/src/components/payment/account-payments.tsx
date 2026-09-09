"use client";

import { PaymentList } from "@/components/payment/payment-list";
import { listAccountPayments } from "@/lib/api/payments";

interface AccountPaymentsProps {
  accountId: string;
}

export const AccountPayments = ({ accountId }: AccountPaymentsProps) => (
  <PaymentList
    queryKey={["account-payments", accountId]}
    queryFn={(query) => listAccountPayments(accountId, query)}
    showCreance
    storageKey="account-payments"
  />
);
