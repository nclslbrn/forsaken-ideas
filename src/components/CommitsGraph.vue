<script lang="ts">
import type { PropType } from 'vue'
import type { Commit, Mode, Bucket, AsciiRow } from '@/commit'

const pad = (n: number): string => String(n).padStart(2, '0')
const keyOf = (d: Date): string =>
    `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`

// first day of the week (Monday) or of the month, in local time
const startOf = (date: string | number | Date, unit: Mode): Date => {
    const d = new Date(date)
    d.setHours(0, 0, 0, 0)
    if (unit === 'month') d.setDate(1)
    else d.setDate(d.getDate() - ((d.getDay() + 6) % 7))
    return d
}
const next = (d: Date, unit: Mode): Date => {
    const n = new Date(d)
    if (unit === 'month') n.setMonth(n.getMonth() + 1)
    else n.setDate(n.getDate() + 7)
    return n
}

// from empty to dense: reorder or swap characters to taste
const RAMP = '`.,°²:;-=+*o>x_vs|\\/!&%0ABXWD§#@'

const clamp01 = (v: number): number => Math.min(1, Math.max(0, v))

// smoothstep: horizontal tangents at each period, so the curve never overshoots
const smooth = (a: number, b: number, t: number): number =>
    a + (b - a) * t * t * (3 - 2 * t)

// deterministic pseudo-random in [-0.5, 0.5], so re-renders never flicker
const noise = (x: number, y: number): number => {
    const h = Math.sin(x * 12.9898 + y * 78.233) * 43758.5453
    return h - Math.floor(h) - 0.5
}

export default {
    name: 'CommitsGraph',
    props: {
        commits: { type: Array as PropType<Commit[]>, default: () => [] },
        maxWeeks: { type: Number, default: 52 },
        maxMonths: { type: Number, default: 36 }
    },

    data() {
        return {
            modes: ['week', 'month'] as Mode[],
            mode: 'week' as Mode,
            selected: 0, // index of the selected bucket
            offset: 0, // 0 = latest window, 1 = the window before,
            rowCount: 14, // chart height in text rows
            colsPerPeriod: 2 // characters per week/month
        }
    },

    computed: {
        allBuckets(): Bucket[] {
            if (!this.commits.length) return []
            const unit = this.mode
            const byKey = new Map<string, Commit[]>()
            for (const c of this.commits) {
                const k = keyOf(startOf(c.date, unit))
                if (!byKey.has(k)) byKey.set(k, [])
                byKey.get(k)!.push(c)
            }
            const times = this.commits.map((c) => +new Date(c.date))
            const end = startOf(Math.max(...times), unit)
            const all: Bucket[] = []
            for (
                let cur = startOf(Math.min(...times), unit);
                cur <= end;
                cur = next(cur, unit)
            ) {
                const k = keyOf(cur)
                all.push({
                    key: k,
                    start: new Date(cur),
                    commits: (byKey.get(k) ?? []).sort((a, b) =>
                        b.date.localeCompare(a.date)
                    )
                })
            }
            return all
        },
        windowSize(): number {
            return this.mode === 'month' ? this.maxMonths : this.maxWeeks
        },
        maxOffset(): number {
            return Math.max(
                0,
                Math.ceil(this.allBuckets.length / this.windowSize) - 1
            )
        },
        buckets(): Bucket[] {
            const size = this.windowSize
            const end = this.allBuckets.length - this.offset * size
            return this.allBuckets.slice(
                Math.max(0, end - size),
                Math.max(0, end)
            )
        },
        canOlder(): boolean {
            return this.offset < this.maxOffset
        },
        canNewer(): boolean {
            return this.offset > 0
        },
        rangeLabel(): string {
            const b = this.buckets
            if (!b.length) return ''
            const f: Intl.DateTimeFormatOptions =
                this.mode === 'month'
                    ? { month: 'short', year: 'numeric' }
                    : { day: 'numeric', month: 'short', year: 'numeric' }
            const a = b[0].start.toLocaleDateString(undefined, f)
            const z = b[b.length - 1].start.toLocaleDateString(undefined, f)
            return a === z ? a : `${a} – ${z}`
        },

        /* ---------- chart geometry ---------- */
        maxY(): number {
            return Math.max(1, ...this.buckets.map((b) => b.commits.length))
        },
        labelFmt(): Intl.DateTimeFormatOptions {
            return this.mode === 'month'
                ? { month: 'short', year: '2-digit' }
                : { day: 'numeric', month: 'short' }
        },
        /* ---------- ASCII chart ---------- */
        yWidth(): number {
            return String(this.maxY).length
        },
        labelIdx(): number[] {
            const n = this.buckets.length
            const k = Math.ceil(8 / this.colsPerPeriod) // keep labels about 8 chars apart
            return this.buckets
                .map((_, i) => i)
                .filter((i) => (n - 1 - i) % k === 0)
        },

        asciiRows(): AsciiRow[] {
            const H = this.rowCount
            const cw = this.colsPerPeriod
            const n = this.buckets.length
            if (!n) return []
            const counts = this.buckets.map((b) => b.commits.length)

            // curve height (in rows) for every text column, interpolated between periods
            const curve: number[] = []
            for (let c = 0; c < n * cw; c++) {
                const p = Math.min(n - 1, Math.max(0, (c - (cw - 1) / 2) / cw))
                const i = Math.floor(p)
                const v = smooth(
                    counts[i],
                    counts[Math.min(n - 1, i + 1)],
                    p - i
                )
                curve.push(0.5 + (v / this.maxY) * (H - 1))
            }

            const mid = Math.round(this.maxY / 2)
            const rows: AsciiRow[] = []
            for (let r = H; r >= 1; r--) {
                const yc = r - 0.5 // vertical centre of this text row
                const chars = curve.map((cy, c) => {
                    const d = yc - cy // > 0 above the curve, < 0 below it
                    // glow around the curve: sharp above, wider below
                    const glow = Math.exp(-(d * d) / (d > 0 ? 0.7 : 2.4))
                    // soft fill under the curve, fading towards the baseline
                    const fill = d < 0 ? 0.5 * clamp01(1 - -d / (H * 0.85)) : 0
                    let t = Math.max(glow, fill)
                    if (t > 0.04) t = clamp01(t + noise(r, c) * 0.14) // grain
                    return RAMP[Math.round(t * (RAMP.length - 1))]
                })

                const cells: string[] = []
                for (let i = 0; i < n; i++)
                    cells.push(chars.slice(i * cw, (i + 1) * cw).join(''))

                let mark = ''
                if (r === H) mark = String(this.maxY)
                else if (r === Math.ceil(H / 2) && mid > 0 && mid < this.maxY)
                    mark = String(mid)
                rows.push({ id: r, y: mark.padStart(this.yWidth), cells })
            }
            return rows
        },
        gutter(): string {
            return ' '.repeat(this.yWidth)
        },
        axisRow(): string {
            return `${this.gutter}└${'─'.repeat(this.buckets.length * this.colsPerPeriod)}`
        },
        markerRow(): string {
            const cw = this.colsPerPeriod
            return `${this.gutter} ${' '.repeat(this.selected * cw + Math.floor((cw - 1) / 2))}▲`
        },
        labelRow(): string {
            let line = ''
            for (const i of this.labelIdx) {
                const start = i * this.colsPerPeriod
                if (line && start <= line.length) continue // would overlap the previous label
                line = line.padEnd(start) + this.label(this.buckets[i])
            }
            return `${this.gutter} ${line}`
        },

        /* ---------- selection / details ---------- */
        sel(): Bucket | null {
            return this.buckets[this.selected] ?? null
        },
        periodTitle(): string {
            if (!this.sel) return ''
            return this.mode === 'month'
                ? this.sel.start.toLocaleDateString(undefined, {
                      month: 'long',
                      year: 'numeric'
                  })
                : `Week of ${this.sel.start.toLocaleDateString(undefined, {
                      day: 'numeric',
                      month: 'long',
                      year: 'numeric'
                  })}`
        }
    },

    watch: {
        buckets: {
            immediate: true,
            handler(b: Bucket[]) {
                this.selected = Math.max(0, b.length - 1)
            }
        },
        mode() {
            this.offset = 0
        },
        commits() {
            this.offset = 0
        }
    },

    methods: {
        cellTitle(i: number): string {
            const b = this.buckets[i]
            const n = b.commits.length
            return `${this.label(b)}: ${n} commit${n === 1 ? '' : 's'}`
        },
        label(b: Bucket): string {
            return b.start.toLocaleDateString(undefined, this.labelFmt)
        },
        move(dir: number): void {
            this.selected = Math.min(
                this.buckets.length - 1,
                Math.max(0, this.selected + dir)
            )
        },
        fmtDate(iso: string): string {
            return new Date(iso).toLocaleString(undefined, {
                dateStyle: 'medium',
                timeStyle: 'short'
            })
        },
        projectsOf(c: Commit): string[] {
            return (
                c.projects ?? [
                    ...new Set(
                        Object.keys(c.folders ?? {})
                            .filter((d) => d.startsWith('sketch/'))
                            .map((d) => d.split('/')[1])
                    )
                ]
            )
        },
        fileCount(c: Commit): number {
            return Object.values(c.folders ?? {}).reduce(
                (n, f) => n + f.length,
                0
            )
        },
        page(dir: 1 | -1): void {
            // dir = 1 goes back in time, -1 comes forward
            this.offset = Math.min(
                this.maxOffset,
                Math.max(0, this.offset + dir)
            )
        }
    }
}
</script>

<template>
    <div class="cg">
        <section class="cg-chart">
            <header class="cg-head">
                <h2>
                    $ git log --by-{{ mode }}<span class="cg-caret">█</span>
                </h2>
                <div
                    class="cg-toggle"
                    role="group"
                    aria-label="Group commits by"
                >
                    <button
                        v-for="m in modes"
                        :key="m"
                        type="button"
                        :aria-pressed="mode === m"
                        @click="mode = m"
                    >
                        [{{ m }}]
                    </button>
                </div>
            </header>

            <div class="cg-pager">
                <button
                    type="button"
                    :disabled="!canOlder"
                    :aria-label="`Older ${windowSize} ${mode}s`"
                    @click="page(1)"
                >
                    &lt;&lt; older
                </button>
                <span>{{ rangeLabel }}</span>
                <button
                    type="button"
                    :disabled="!canNewer"
                    :aria-label="`Newer ${windowSize} ${mode}s`"
                    @click="page(-1)"
                >
                    newer &gt;&gt;
                </button>
            </div>

            <p v-if="!buckets.length" class="cg-empty">-- no commits --</p>

            <div
                v-else
                class="cg-ascii"
                tabindex="0"
                role="group"
                aria-label="Commit activity. Use left and right arrow keys to change period."
                @keydown.left.prevent="move(-1)"
                @keydown.right.prevent="move(1)"
                @keydown.home.prevent="selected = 0"
                @keydown.end.prevent="selected = buckets.length - 1"
            >
                <div class="cg-plot" aria-hidden="true">
                    <div v-for="row in asciiRows" :key="row.id" class="cg-row">
                        <span class="cg-dim">{{ row.y }}│</span>
                        <span
                            v-for="(ch, i) in row.cells"
                            :key="i"
                            :class="['cg-cell', { active: i === selected }]"
                            :title="cellTitle(i)"
                            @click="selected = i"
                            >{{ ch }}</span
                        >
                    </div>
                    <div class="cg-row cg-dim">{{ axisRow }}</div>
                    <div class="cg-row">{{ markerRow }}</div>
                    <div class="cg-row cg-dim">{{ labelRow }}</div>
                </div>
            </div>
        </section>

        <aside class="cg-detail" aria-live="polite">
            <template v-if="sel">
                <h3>{{ periodTitle }}</h3>
                <p class="cg-count">
                    {{ sel.commits.length }} commit{{
                        sel.commits.length === 1 ? '' : 's'
                    }}
                </p>

                <p v-if="!sel.commits.length" class="cg-empty">
                    Nothing this period.
                </p>

                <ul class="cg-commits">
                    <li v-for="c in sel.commits" :key="c.sha">
                        <details>
                            <summary>
                                <a
                                    :href="c.url"
                                    target="_blank"
                                    rel="noopener"
                                    >{{ c.sha }}</a
                                >
                                {{ c.message }}
                                <span
                                    v-for="p in projectsOf(c)"
                                    :key="p"
                                    class="cg-badge"
                                    >{{ p }}</span
                                >
                            </summary>
                            <small class="cg-meta">
                                {{ c.author }} · {{ fmtDate(c.date) }} ·
                                {{ fileCount(c) }} files
                            </small>
                            <div
                                v-for="(files, dir) in c.folders"
                                :key="dir"
                                class="cg-folder"
                            >
                                <strong>{{ dir }}/</strong>
                                <ul>
                                    <li
                                        v-for="f in files"
                                        :key="f.name"
                                        :class="f.status"
                                    >
                                        {{ f.name }}
                                    </li>
                                </ul>
                            </div>
                        </details>
                    </li>
                </ul>
            </template>
        </aside>
    </div>
</template>

<style scoped>
.cg {
    --cg-fg: hsl(from var(--color-primary) h s calc(l - 5));
    --cg-hi: hsl(from var(--color-primary) h s calc(l - 10));

    --cg-added: var(--color-primary);
    --cg-removed: var(--color-secondary);
    --cg-renamed: var(--color-primary);

    display: grid;
    width: 100%;
    min-width: 0;
    grid-template-columns: minmax(0, 2fr) minmax(260px, 1fr);
    gap: 1.5rem;
    align-items: start;
    padding: 1rem;
    background: var(--color-bg);
    color: var(--color-text);
    font-family: var(--font-mono);
    font-size: var(--fs-sm);
    line-height: var(--lh-ui);
    background-image: repeating-linear-gradient(
        0deg,
        transparent 0 2px,
        color-mix(in srgb, var(--color-border) 50%, transparent) 2px 3px
    ); /* scanlines */
}
@media (max-width: 800px) {
    .cg {
        grid-template-columns: minmax(0, 1fr);
    }
}
.cg a {
    color: var(--cg-hi);
}

.cg-head {
    display: flex;
    justify-content: space-between;
    align-items: center;
    gap: 1rem;
    flex-wrap: wrap;
}
.cg-head h2 {
    margin: 0;
    font-size: var(--fs-md);
    font-weight: var(--fw-medium);
}
.cg-caret {
    margin-left: 0.2ch;
}

.cg button {
    font: inherit;
    color: inherit;
    background: transparent;
    border: 0;
    padding: 0.1rem 0.3rem;
    cursor: pointer;
    text-shadow: inherit;
}
.cg button:hover:not(:disabled) {
    text-decoration: underline;
}
.cg button[aria-pressed='true'] {
    background: var(--cg-fg);
    color: var(--color-bg);
    text-shadow: none;
}
.cg button:disabled {
    opacity: 0.3;
    cursor: default;
}
.cg button:focus-visible,
.cg-ascii:focus-visible {
    outline: 1px dashed var(--cg-fg);
    outline-offset: 3px;
}

.cg-pager {
    display: flex;
    align-items: center;
    justify-content: space-between;
    gap: 0.5rem;
    margin: 0.5rem 0;
}
.cg-pager span {
    flex: 1;
    text-align: center;
    opacity: 0.7;
}

/* ----- ASCII chart ----- */
.cg-ascii {
    overflow-x: auto;
    padding-bottom: 0.25rem;
}
.cg-row {
    white-space: pre;
}
.cg-dim {
    opacity: 0.55;
}
/* was: display: inline-block; width: 2ch; cursor: pointer; */
.cg-cell {
    display: inline-block;
    cursor: pointer;
}

/* was: line-height: 1.15; */
.cg-plot {
    width: max-content;
    line-height: 1.1;
}

.cg-cell:hover {
    background: color-mix(in srgb, var(--cg-fg) 12%, transparent);
}
.cg-cell.active {
    background: color-mix(in srgb, var(--cg-fg) 25%, transparent);
    color: var(--cg-hi);
}

/* ----- detail panel ----- */
.cg-detail {
    max-height: 340px;
    overflow: auto;
    padding: 0 0.5rem 0 1rem;
    border-left: 1px dashed var(--cg-fg);
}
@media (max-width: 800px) {
    .cg-detail {
        border-left: 0;
        border-top: 1px dashed var(--cg-fg);
        padding: 1rem 0 0;
    }
}
.cg-nav {
    display: flex;
    align-items: center;
    justify-content: space-between;
    gap: 0.5rem;
}
.cg-nav h3 {
    flex: 1;
    margin: 0;
    font-size: var(--fs-md);
    font-weight: var(--fw-medium);
    text-align: center;
}
.cg-nav h3::before {
    content: '> ';
}
.cg-count,
.cg-meta,
.cg-empty {
    opacity: 0.7;
    margin: 0.25rem 0 0.75rem;
}
.cg-commits,
.cg-commits ul {
    list-style: none;
    padding: 0;
    margin: 0;
}
.cg-commits > li {
    padding: 0.5rem 0;
    border-bottom: 1px dotted color-mix(in srgb, var(--cg-fg) 40%, transparent);
}
.cg-commits summary {
    cursor: pointer;
}
.cg-badge {
    margin-left: 0.5ch;
    opacity: 0.8;
}
.cg-badge::before {
    content: '[';
}
.cg-badge::after {
    content: ']';
}
.cg-folder {
    margin-top: 0.4rem;
    font-size: var(--fs-xs);
}
.cg-folder li {
    padding-left: 1.5ch;
    position: relative;
}
.cg-folder li::before {
    content: '~';
    position: absolute;
    left: 0;
}
.cg-folder li.added::before {
    content: '+';
    color: var(--cg-added);
}
.cg-folder li.removed::before {
    content: '-';
    color: var(--cg-removed);
}
.cg-folder li.renamed::before {
    content: '>';
    color: var(--cg-renamed);
}
</style>
