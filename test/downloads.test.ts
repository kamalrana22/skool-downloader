import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import http from 'node:http';
import os from 'node:os';
import path from 'node:path';
import type { AddressInfo } from 'node:net';
import { Downloader } from '../src/downloader.js';
import { Scraper, type Lesson } from '../src/scraper.js';
import { downloadCourse } from '../src/index.js';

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

test('yt-dlp is never told to skip certificate checks', async () => {
    const dir = tempDir();
    let args: string[] = [];
    const downloader = new Downloader(quiet);
    (downloader as any).ytDlp = { execPromise: async (a: string[]) => { args = a; } };
    await downloader.downloadVideo('https://example.com/v', dir, 'video');
    fs.rmSync(dir, { recursive: true });
    assert.ok(args.includes('https://example.com/v'));
    assert.ok(!args.some(a => a.startsWith('--no-check-certificate')));
});

test('missing videos are reported and not counted as complete', async (t) => {
    const dir = path.join(tempDir(), 'course');
    const lessons = ['good', 'broken', 'nolink', 'saved', 'crash', 'text'].map((id, i) => ({
        id, title: id, url: id, index: i + 1
    }));
    t.mock.method(Scraper.prototype, 'close', async () => {});
    t.mock.method(Scraper.prototype, 'parseClassroom', async () => ({
        groupName: 'G', courseName: 'C', modules: [{ title: 'M', index: 1, lessons }]
    }));
    t.mock.method(Scraper.prototype, 'extractLessonData', async (id: string): Promise<Lesson> => {
        if (id === 'crash') throw new Error('page crashed');
        const lesson = { id, title: id, url: id };
        if (id === 'good' || id === 'broken') return { ...lesson, videoLink: id };
        if (id === 'nolink' || id === 'saved') return { ...lesson, videoError: 'no stream link' };
        return lesson;
    });
    t.mock.method(Downloader.prototype, 'downloadVideo', async (url: string) => {
        if (url === 'broken') throw new Error(`WARNING: ${'x'.repeat(600)}\nERROR: HTTP Error 403`);
    });
    const savedDir = path.join(dir, '1-M', '4-saved');
    fs.mkdirSync(savedDir, { recursive: true });
    fs.writeFileSync(path.join(savedDir, 'video.mp4'), 'from an earlier run');

    const output: string[] = [];
    const log = (message: string) => { output.push(message); };
    const summary = await downloadCourse({
        url: 'https://www.skool.com/g/classroom/c', outputDir: dir, suppressIndexLogs: true,
        logger: { info: log, warn: log, error: log, debug() {} }
    });

    assert.equal(summary.completedLessons, 3);
    assert.equal(summary.failedLessons, 1);
    assert.deepEqual(
        summary.problems.map(p => `${p.kind}:${p.lessonTitle}`).sort(),
        ['lesson:crash', 'video:broken', 'video:nolink']
    );
    const text = output.join('\n');
    assert.match(text, /WITHOUT their video \(2\):\n  \[1\.2\] broken: ERROR: HTTP Error 403\n  \[1\.3\] nolink: no stream link/);
    assert.doesNotMatch(text, /All downloads complete/);
    fs.rmSync(path.dirname(dir), { recursive: true });
});
