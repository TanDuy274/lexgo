/**
 * Redis giả trong bộ nhớ cho unit test của auth (AuthService, RateLimitService đều tự `new Redis()`):
 *   jest.mock('ioredis', () => jest.requireActual('../../../test/mock-redis'));
 * Mọi instance dùng chung một kho (như một server Redis thật); `failing = true` giả Redis mất kết nối.
 */
export default class MockRedis {
  static store = new Map<string, { value: number; expiresAt?: number }>();
  static failing = false;

  private live(key: string) {
    const e = MockRedis.store.get(key);
    if (e?.expiresAt && e.expiresAt <= Date.now()) {
      MockRedis.store.delete(key);
      return undefined;
    }
    return e;
  }
  private run<T>(fn: () => T): Promise<T> {
    return Promise.resolve().then(() => {
      if (MockRedis.failing)
        throw new Error('connect ECONNREFUSED 127.0.0.1:6379');
      return fn();
    });
  }
  incr(key: string) {
    return this.run(() => {
      const e = this.live(key) ?? { value: 0 };
      e.value += 1;
      MockRedis.store.set(key, e);
      return e.value;
    });
  }
  expire(key: string, seconds: number) {
    return this.run(() => {
      const e = this.live(key);
      if (e) e.expiresAt = Date.now() + seconds * 1000;
      return e ? 1 : 0;
    });
  }
  /** Chỉ hỗ trợ dạng set(key, value, 'EX', giây) mà auth dùng */
  set(key: string, value: string, _ex?: 'EX', seconds?: number) {
    return this.run(() => {
      MockRedis.store.set(key, {
        value: Number(value),
        expiresAt: seconds ? Date.now() + seconds * 1000 : undefined,
      });
      return 'OK';
    });
  }
  get(key: string) {
    return this.run(() => {
      const e = this.live(key);
      return e ? String(e.value) : null;
    });
  }
  ttl(key: string) {
    return this.run(() => {
      const e = this.live(key);
      if (!e) return -2;
      return e.expiresAt ? Math.ceil((e.expiresAt - Date.now()) / 1000) : -1;
    });
  }
  del(key: string) {
    return this.run(() => (MockRedis.store.delete(key) ? 1 : 0));
  }
  disconnect() {}
}
