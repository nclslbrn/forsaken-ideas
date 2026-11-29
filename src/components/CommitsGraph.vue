<script lang="ts">
import type { PropType } from 'vue'
import type { Commit, Mode, Bucket, Margin, Point } from '@/commit'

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
            offset: 0, // 0 = latest window, 1 = the window before, ...
            W: 640,
            H: 260,
            M: { t: 16, r: 16, b: 32, l: 36 } as Margin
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
        step(): number {
            const inner = this.W - this.M.l - this.M.r
            return this.buckets.length > 1
                ? inner / (this.buckets.length - 1)
                : inner
        },
        points(): Point[] {
            return this.buckets.map((b, i): Point => [
                this.x(i),
                this.y(b.commits.length)
            ])
        },
        // smooth curve with horizontal tangents: never overshoots below 0 or above the max
        linePath(): string {
            const p = this.points
            if (!p.length) return ''
            let d = `M${p[0][0]},${p[0][1]}`
            for (let i = 1; i < p.length; i++) {
                const [x0, y0] = p[i - 1]
                const [x1, y1] = p[i]
                const mx = (x0 + x1) / 2
                d += ` C${mx},${y0} ${mx},${y1} ${x1},${y1}`
            }
            return d
        },
        areaPath(): string {
            const p = this.points
            if (!p.length) return ''
            const base = this.y(0)
            return `${this.linePath} L${p[p.length - 1][0]},${base} L${p[0][0]},${base} Z`
        },
        ticks(): number[] {
            return [...new Set([0, Math.round(this.maxY / 2), this.maxY])]
        },
        labelFmt(): Intl.DateTimeFormatOptions {
            return this.mode === 'month'
                ? { month: 'short', year: '2-digit' }
                : { day: 'numeric', month: 'short' }
        },
        labelIdx(): number[] {
            const n = this.buckets.length
            const k = Math.ceil(n / 8)
            return this.buckets
                .map((_, i) => i)
                .filter((i) => (n - 1 - i) % k === 0)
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
        x(i: number): number {
            const { M, W } = this
            return this.buckets.length > 1
                ? M.l + i * this.step
                : (M.l + W - M.r) / 2
        },
        y(v: number): number {
            const { M, H } = this
            return H - M.b - (v / this.maxY) * (H - M.t - M.b)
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
                <h2>Commits per {{ mode }}</h2>
                <div
                    class="cg-toggle"
                    role="group"
                    aria-label="Group commits by"
                >
                    <button
                        v-for="m in modes"
                        :key="m"
                        :aria-pressed="mode === m"
                        @click="mode = m"
                    >
                        {{ m }}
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
                    ‹ Older
                </button>
                <span>{{ rangeLabel }}</span>
                <button
                    type="button"
                    :disabled="!canNewer"
                    :aria-label="`Newer ${windowSize} ${mode}s`"
                    @click="page(-1)"
                >
                    Newer ›
                </button>
            </div>
            <p v-if="!buckets.length" class="cg-empty">
                No commits to display.
            </p>

            <svg
                v-else
                :viewBox="`0 0 ${W} ${H}`"
                class="cg-svg"
                tabindex="0"
                role="group"
                aria-label="Commit activity. Use left and right arrow keys to change period."
                @keydown.left.prevent="move(-1)"
                @keydown.right.prevent="move(1)"
            >
                <g class="cg-grid">
                    <g v-for="t in ticks" :key="t">
                        <line :x1="M.l" :x2="W - M.r" :y1="y(t)" :y2="y(t)" />
                        <text :x="M.l - 6" :y="y(t) + 4" text-anchor="end">
                            {{ t }}
                        </text>
                    </g>
                </g>

                <path class="cg-area" :d="areaPath" />
                <path class="cg-line" :d="linePath" />

                <line
                    class="cg-cursor"
                    :x1="x(selected)"
                    :x2="x(selected)"
                    :y1="M.t"
                    :y2="H - M.b"
                />
                <circle
                    v-for="(p, i) in points"
                    v-show="buckets.length <= 60 || i === selected"
                    :key="buckets[i].key"
                    :cx="p[0]"
                    :cy="p[1]"
                    :r="i === selected ? 5 : 2.5"
                    :class="['cg-dot', { active: i === selected }]"
                />

                <text
                    v-for="i in labelIdx"
                    :key="'l' + i"
                    class="cg-label"
                    :x="x(i)"
                    :y="H - 10"
                    text-anchor="middle"
                >
                    {{ label(buckets[i]) }}
                </text>

                <!-- one invisible clickable column per bucket -->
                <rect
                    v-for="(b, i) in buckets"
                    :key="'h' + b.key"
                    class="cg-hit"
                    :x="x(i) - step / 2"
                    y="0"
                    :width="step"
                    :height="H - M.b"
                    @click="selected = i"
                >
                    <title>
                        {{ label(b) }}: {{ b.commits.length }} commits
                    </title>
                </rect>
            </svg>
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
    --cg-added: #2e9e5b;
    --cg-removed: #d33f49;
    --cg-renamed: #3a7bd5;
    display: grid;
    margin-bottom: 2rem;
    grid-template-columns: minmax(0, 2fr) minmax(260px, 1fr);
    gap: 1.5rem;
    align-items: start;
    max-width: 1280px;
    width: 100%;
}
@media (max-width: 800px) {
    .cg {
        grid-template-columns: 1fr;
    }
}

.cg-head {
    display: flex;
    justify-content: space-between;
    align-items: center;
    gap: 1rem;
}
.cg-head h2 {
    margin: 0;
    font-size: 1.1rem;
}

.cg-pager {
    display: flex;
    align-items: center;
    justify-content: space-between;
    gap: 0.5rem;
    margin: 0.5rem 0;
    font-size: 0.85rem;
}
.cg-pager span {
    opacity: 0.7;
    text-align: center;
    flex: 1;
}
.cg-pager button {
    font: inherit;
    padding: 0.2rem 0.6rem;
    cursor: pointer;
    background: transparent;
    color: inherit;
    border: 1px solid currentColor;
}
.cg-pager button:disabled {
    opacity: 0.3;
    cursor: default;
}

.cg-toggle button {
    font: inherit;
    padding: 0.25rem 0.7rem;
    cursor: pointer;
    background: transparent;
    color: inherit;
    border: 1px solid var(--color-bg);
}
.cg-toggle button[aria-pressed='true'] {
    background: var(--color-primary);
    border-color: var(--color-primary);
    color: var(--color-bg);
}

.cg-svg {
    width: 100%;
    height: auto;
    display: block;
    outline-offset: 4px;
}
.cg-grid line {
    stroke: currentColor;
    opacity: 0.15;
}
.cg-grid text,
.cg-label {
    fill: currentColor;
    font-size: 11px;
    opacity: 0.7;
}
.cg-area {
    fill: var(--color-primary);
    opacity: 0.15;
}
.cg-line {
    fill: none;
    stroke: var(--color-primary);
    stroke-width: 2;
}
.cg-cursor {
    stroke: currentColor;
    opacity: 0.3;
    stroke-dasharray: 3 3;
}
.cg-dot {
    fill: var(--color-primary);
}
.cg-dot.active {
    stroke: #fff;
    stroke-width: 2;
}
.cg-hit {
    fill: transparent;
    cursor: pointer;
}
.cg-hit:hover {
    fill: currentColor;
    opacity: 0.05;
}

.cg-detail {
    max-height: 420px;
    overflow: auto;
    padding-right: 0.5rem;
}
.cg-detail h3 {
    margin: 0;
    font-size: 1rem;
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
    border-bottom: 1px solid color-mix(in srgb, currentColor 15%, transparent);
}
.cg-commits summary {
    cursor: pointer;
}
.cg-badge {
    display: inline-block;
    margin-left: 0.35rem;
    padding: 0 0.4rem;
    font-size: 0.75rem;
    border: 1px solid currentColor;
    border-radius: 99px;
}
.cg-folder {
    margin-top: 0.4rem;
    font-size: 0.85rem;
}
.cg-folder li {
    padding-left: 1rem;
    position: relative;
}
.cg-folder li::before {
    content: '•';
    position: absolute;
    left: 0.2rem;
}
.cg-folder li.added::before {
    color: var(--cg-added);
}
.cg-folder li.removed::before {
    color: var(--cg-removed);
}
.cg-folder li.renamed::before {
    color: var(--cg-renamed);
}
</style>
