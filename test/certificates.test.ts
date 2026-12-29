import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { Downloader } from '../src/downloader.js';

test('yt-dlp is never told to skip certificate checks', async () => {
    const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'skool-test-'));
    let args: string[] = [];
    const downloader = new Downloader({ info() {}, warn() {}, error() {}, debug() {} });
    (downloader as any).ytDlp = { execPromise: async (a: string[]) => { args = a; } };
    await downloader.downloadVideo('https://example.com/v', dir, 'video');
    fs.rmSync(dir, { recursive: true });
    assert.ok(args.includes('https://example.com/v'));
    assert.ok(!args.some(a => a.startsWith('--no-check-certificate')));
});
