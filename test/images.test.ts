import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import http from 'node:http';
import os from 'node:os';
import path from 'node:path';
import type { AddressInfo } from 'node:net';
import { Downloader } from '../src/downloader.js';

const quiet = { info() {}, warn() {}, error() {}, debug() {} };
const tempDir = () => fs.mkdtempSync(path.join(os.tmpdir(), 'skool-test-'));

test('images sharing a base name are saved separately, repeats only once', async () => {
    const requests: string[] = [];
    const server = http.createServer((req, res) => {
        requests.push(req.url!);
        res.end(`content of ${req.url}`);
    });
    await new Promise<void>(resolve => server.listen(0, '127.0.0.1', resolve));
    const dir = tempDir();
    try {
        const base = `http://127.0.0.1:${(server.address() as AddressInfo).port}`;
        const urls = ['/a/image.png', '/b/image.png', '/a/image.png', '/a/image.png?v=2', '/my%20pic.png'];
        const html = await new Downloader(quiet).localizeImages(
            urls.map(u => `<img src="${base}${u}" alt="" />`).join(''), dir
        );
        const sources = [...html.matchAll(/src="([^"]+)"/g)].map(m => decodeURIComponent(m[1]!));
        assert.deepEqual(sources.map(s => fs.readFileSync(path.join(dir, s), 'utf8')), urls.map(u => `content of ${u}`));
        assert.equal(requests.length, 4);
    } finally {
        server.close();
        fs.rmSync(dir, { recursive: true });
    }
});
