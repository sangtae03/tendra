import { MemoryRepository } from './MemoryRepository';
import type { Repository } from './Repository';

/** 웹 미리보기에서는 SQLite(wasm)를 쓰지 않고 메모리에만 둔다. 새로고침하면 사라진다. */
export function createRepository(): Repository {
  return new MemoryRepository();
}
