import { SessionsService } from './sessions.service';

describe('SessionsService', () => {
  let service: SessionsService;

  beforeEach(() => {
    service = new SessionsService();
  });

  it('tracks unique connected sessions across multiple clients', () => {
    expect(service.getActiveCount()).toBe(0);
    expect(service.addSession('tab-1')).toBe(1);
    expect(service.addSession('tab-2')).toBe(2);
    expect(service.getActiveCount()).toBe(2);
  });

  it('treats duplicate connection events for the same socket id as idempotent', () => {
    service.addSession('tab-1');
    expect(service.addSession('tab-1')).toBe(1);
  });

  it('handles repeated disconnects without negative counts', () => {
    service.addSession('tab-1');
    expect(service.removeSession('tab-1')).toBe(0);
    expect(service.removeSession('tab-1')).toBe(0);
    expect(service.removeSession('unknown-tab')).toBe(0);
  });
});
