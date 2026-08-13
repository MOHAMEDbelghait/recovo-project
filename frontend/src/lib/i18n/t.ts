import type { Messages } from "@/lib/i18n/messages/en";

/** Flattens the nested Messages shape into "a.b.c" dot-path keys, typed against string leaves only. */
type DotPaths<T> = T extends string
  ? never
  : {
      [K in keyof T & string]: T[K] extends string ? K : `${K}.${DotPaths<T[K]>}`;
    }[keyof T & string];

export type MessageKey = DotPaths<Messages>;

const getByPath = (messages: Messages, path: string): string => {
  const value = path.split(".").reduce<unknown>((acc, segment) => {
    if (acc && typeof acc === "object" && segment in acc) return (acc as Record<string, unknown>)[segment];
    return undefined;
  }, messages);
  if (typeof value !== "string") {
    // Missing/mistyped key — surface it loudly in dev instead of silently rendering "undefined".
    console.error(`[i18n] Missing message for key "${path}"`);
    return path;
  }
  return value;
};

const interpolate = (template: string, params?: Record<string, string | number>): string => {
  if (!params) return template;
  return template.replace(/\{(\w+)\}/g, (match, key: string) =>
    key in params ? String(params[key]) : match,
  );
};

export const createTranslator = (messages: Messages) => {
  return (key: MessageKey, params?: Record<string, string | number>): string =>
    interpolate(getByPath(messages, key), params);
};

export type Translator = ReturnType<typeof createTranslator>;
