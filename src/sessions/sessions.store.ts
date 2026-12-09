export const SESSIONS_STORE = Symbol('SESSIONS_STORE');

export interface SessionsStore {
  add(socketId: string): number;
  remove(socketId: string): number;
  count(): number;
  clear(): void;
}

export class InMemorySessionsStore implements SessionsStore {
  private readonly activeSocketIds = new Set<string>();

  add(socketId: string): number {
    if (socketId) {
      this.activeSocketIds.add(socketId);
    }
    return this.activeSocketIds.size;
  }

  remove(socketId: string): number {
    if (socketId) {
      this.activeSocketIds.delete(socketId);
    }
    return this.activeSocketIds.size;
  }

  count(): number {
    return this.activeSocketIds.size;
  }

  clear(): void {
    this.activeSocketIds.clear();
  }
}
