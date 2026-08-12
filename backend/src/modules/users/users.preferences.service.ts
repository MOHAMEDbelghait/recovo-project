import { AppDataSource } from "../../config/data-source.js";
import { UserPreference } from "../../entities/UserPreference.js";

const prefRepo = () => AppDataSource.getRepository(UserPreference);

const getPreferences = async (userId: string): Promise<Record<string, unknown>> => {
  const existing = await prefRepo().findOne({ where: { userId } });
  return (existing?.prefs as Record<string, unknown> | null) ?? {};
};

const setPreferences = async (
  userId: string,
  prefs: Record<string, unknown>,
): Promise<Record<string, unknown>> => {
  const existing = await prefRepo().findOne({ where: { userId } });
  if (existing) {
    existing.prefs = prefs;
    await prefRepo().save(existing);
  } else {
    await prefRepo().save(prefRepo().create({ userId, prefs }));
  }
  return prefs;
};

export const UsersPreferencesService = { getPreferences, setPreferences };
