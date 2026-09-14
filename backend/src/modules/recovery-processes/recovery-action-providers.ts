export interface RecoveryProviderResult {
  success: boolean;
  message?: string;
  externalReference?: string;
}

export interface RecoverySmsRequest {
  to: string;
  message: string;
  idempotencyKey: string;
}

export interface RecoveryEmailRequest {
  to: string;
  subject: string;
  body: string;
  idempotencyKey: string;
}

export interface RecoveryCallRequest {
  to: string;
  purpose: string;
  idempotencyKey: string;
}

export interface RecoverySmsProvider {
  send(request: RecoverySmsRequest): Promise<RecoveryProviderResult>;
}

export interface RecoveryEmailProvider {
  send(request: RecoveryEmailRequest): Promise<RecoveryProviderResult>;
}

export interface RecoveryCallProvider {
  call(request: RecoveryCallRequest): Promise<RecoveryProviderResult>;
}

const unavailableSmsProvider: RecoverySmsProvider = {
  send: async () => ({ success: false, message: "SMS provider is not configured" }),
};

const unavailableEmailProvider: RecoveryEmailProvider = {
  send: async () => ({ success: false, message: "Email provider is not configured" }),
};

const unavailableCallProvider: RecoveryCallProvider = {
  call: async () => ({ success: false, message: "Reminder call provider is not configured" }),
};

export interface RecoveryActionProviders {
  sms: RecoverySmsProvider;
  email: RecoveryEmailProvider;
  call: RecoveryCallProvider;
}

export const defaultRecoveryActionProviders: RecoveryActionProviders = {
  sms: unavailableSmsProvider,
  email: unavailableEmailProvider,
  call: unavailableCallProvider,
};
