import { describe, expect, it } from '@jest/globals';
import { ConflictException } from '@nestjs/common';
import type { Request, Response } from 'express';
import { WopiController } from './wopi.controller';

function responseState() {
  const state = { status: 0, ended: false, headers: {} as Record<string, string>, body: undefined as unknown };
  const response = { setHeader(name: string, value: string) { state.headers[name] = value; }, status(code: number) { state.status = code; return this; }, end() { state.ended = true; }, json(value: unknown) { state.body = value; } };
  return { state, response: response as unknown as Response };
}
const request = (headers: Record<string, string>) => ({ headers: { 'content-length': '8' }, header: (name: string) => headers[name] }) as unknown as Request;

describe('Office protocol responses', () => {
  it('returns a competing lock with HTTP 409', async () => {
    const controller = new WopiController({ async processWopiLock() { return { status: 409, lock: 'existing-session' }; } } as never);
    const { state, response } = responseState();
    await controller.lock('file', 'token', request({ 'X-WOPI-Override': 'LOCK', 'X-WOPI-Lock': 'new-session' }), response);
    expect(state.status).toBe(409); expect(state.headers['X-WOPI-Lock']).toBe('existing-session'); expect(state.ended).toBe(true);
  });
  it('returns HTTP 200 and the accepted version ID after save', async () => {
    let receivedLock: string | undefined;
    const controller = new WopiController({ async putWopiFileContents(_file: string, _token: string, _stream: unknown, _length: number, lock?: string) { receivedLock = lock; return { versionId: 'new-version' }; } } as never);
    const { state, response } = responseState();
    await controller.putContents('file', 'token', request({ 'X-WOPI-Lock': 'session' }), response);
    expect(receivedLock).toBe('session'); expect(state.status).toBe(200); expect(state.headers['X-WOPI-ItemVersion']).toBe('new-version');
  });
  it('returns the active lock when save loses its lock', async () => {
    const controller = new WopiController({ async putWopiFileContents() { throw new ConflictException({ errorCode: 'WOPI_LOCK_MISMATCH', lock: 'replacement' }); } } as never);
    const { state, response } = responseState();
    await controller.putContents('file', 'token', request({ 'X-WOPI-Lock': 'expired' }), response);
    expect(state.status).toBe(409); expect(state.headers['X-WOPI-Lock']).toBe('replacement'); expect(state.body).toBeUndefined();
  });
  it('rejects an unsupported protocol action before invoking the facade', async () => {
    const controller = new WopiController({} as never);
    await expect(controller.lock('file', 'token', request({ 'X-WOPI-Override': 'UNKNOWN' }), responseState().response)).rejects.toMatchObject({ status: 400 });
  });
});
