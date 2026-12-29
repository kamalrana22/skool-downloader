/** Something a course download could not save. */
export type DownloadProblem = {
    /** 'lesson': nothing was saved. 'video': the page was saved without its video. */
    kind: 'lesson' | 'video';
    moduleIndex: number;
    lessonIndex: number;
    lessonTitle: string;
    error: string;
};

function shorten(error: string) {
    const lines = error.split('\n').map(line => line.trim()).filter(Boolean);
    // yt-dlp prints warnings first; the line that explains the failure starts with ERROR.
    const line = lines.find(l => l.startsWith('ERROR')) ?? lines[0] ?? 'Unknown error';
    return line.length > 200 ? `${line.slice(0, 197)}...` : line;
}

/** Describes what is missing from a finished download, or returns null if nothing is. */
export function formatProblems(problems: DownloadProblem[]): string | null {
    if (problems.length === 0) return null;

    const sorted = [...problems].sort((a, b) => a.moduleIndex - b.moduleIndex || a.lessonIndex - b.lessonIndex);
    const lines: string[] = [];
    const addSection = (kind: DownloadProblem['kind'], heading: string) => {
        const matching = sorted.filter(p => p.kind === kind);
        if (matching.length === 0) return;
        lines.push(`${heading} (${matching.length}):`);
        for (const p of matching) {
            lines.push(`  [${p.moduleIndex}.${p.lessonIndex}] ${p.lessonTitle}: ${shorten(p.error)}`);
        }
    };

    addSection('video', '⚠️ Lessons saved WITHOUT their video');
    addSection('lesson', '⚠️ Lessons that failed completely');
    lines.push('Run the same download again to retry these.');
    return lines.join('\n');
}
