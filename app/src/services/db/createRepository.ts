import type { Repository } from './Repository';
import { SqliteRepository } from './SqliteRepository';

/** 휴대폰(안드로이드·iOS): 데모 기록은 emg_demo.db(SQLite)에 저장한다. 웹은 createRepository.web.ts가 대신한다. */
export function createRepository(): Repository {
  return new SqliteRepository('emg_demo.db');
}
