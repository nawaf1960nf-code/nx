import { getDb } from "./db";
import { createRepo, type Repo } from "./repo";

export { MatnDB, getDb } from "./db";
export { MIGRATIONS, SCHEMA_VERSION, DEFAULT_DB_NAME, GUEST_USER_ID, type Migration } from "./schema";
export { DataError, type DataErrorCode } from "./errors";
export { newId, sameContent } from "./ids";
export { requestPersistentStorage, getStorageInfo, type StorageInfo } from "./storage";
export { runStartupMaintenance, type MaintenanceReport } from "./maintenance";
export {
  createRepo,
  SOFT_DELETE_DAYS,
  type Repo,
  type RepoOptions,
  type StartSessionInput,
  type LogSetInput,
  type SetEdit,
  type Performance,
  type LastPerformanceOptions,
  type ImportResult,
} from "./repo";

let repo: Repo | null = null;

/** مستودع التطبيق (في المتصفح). الاختبارات تستخدم createRepo مع قاعدة خاصة. */
export function getRepo(): Repo {
  repo ??= createRepo(getDb());
  return repo;
}
