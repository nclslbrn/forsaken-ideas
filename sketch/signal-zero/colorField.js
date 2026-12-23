import { pickRandom } from '@thi.ng/random'
import THEMES from './THEMES'

const { abs, ceil, floor, min, max, random, sign, sin, PI } = Math

// Fastest drift of a line when the animation doesn't push it (cells per frame)
const DRIFT = 0.12
// How much the movement of the animation pushes the colors
const FLOW = 0.8
// Fastest push from the animation (cells per frame)
const MAX_FLOW = 4.0
// Part of the speed gap filled at each frame, low values are smoother
const INERTIA = 0.5
// Number of frames between two changes of sliding axis / of main tone
const AXIS_DURATION = 250
const TONE_DURATION = 200
// Chance for a line to follow the main tone, instead of picking its own
const FOLLOW = 0.94
// Largest number of tones at start, the others appear over time
const START_TONES = 1

const clamp = (value, limit) => min(limit, max(-limit, value))
const between = (a, b) => a + random() * (b - a)
const randomTone = (tones) => floor(random() * tones.length)
const otherTone = (tones, tone) =>
    (tone + 1 + floor(random() * (tones.length - 1))) % tones.length

/**
 * Each line has its own drift, but close to the one of its neighbours: colors
 * are stretched in waves rather than scattered.
 */
const createLines = (count) => {
    const phases = [random(), random()].map((v) => v * 2 * PI)
    return Array.from({ length: count }, (_, i) => {
        const a = (i / count) * 2 * PI
        const wave = sin(a + phases[0]) * 0.65 + sin(a * 2 + phases[1]) * 0.35
        return {
            drift: wave * DRIFT,
            speed: 0,
            // Random start, so the lines don't step at the same time
            offset: between(-1, 1),
            tone: 0,
            // Number of cells to fill before picking a tone again
            run: 0
        }
    })
}

/**
 * The colors are saved in an array of tone indices (one per cell of the grid),
 * its rows and columns slide independently from each other. The tones come from
 * a random theme, kept until the next launch.
 */
export const createColorField = (cols, rows) => {
    const [background, ...tones] = pickRandom(THEMES)
    const first = randomTone(tones)
    // Small themes start with fewer tones, to keep some for later
    const startTones = min(START_TONES, ceil(tones.length / 2))
    return {
        background,
        tones,
        cols,
        rows,
        cells: Uint8Array.from(
            { length: cols * rows },
            (_, i) =>
                (first + floor(((i % cols) / cols) * startTones)) % tones.length
        ),
        lines: {
            x: createLines(rows),
            y: createLines(cols)
        },
        axis: random() > 0.5 ? 'x' : 'y',
        tone: otherTone(tones, first),
        frame: 0,
        previous: null
    }
}

export const colorAt = ({ cells, cols, tones }, x, y) =>
    tones[cells[y * cols + x]]

/**
 * Speed (cells per frame) at which the weights move along a line, found by
 * comparing their variation in time with their variation in space.
 */
const lineFlow = (now, before, length) => {
    let product = 0,
        slope = 0
    for (let i = 1; i < length - 1; i++) {
        const space = (now(i + 1) - now(i - 1)) / 2
        product -= (now(i) - before(i)) * space
        slope += space * space
    }
    return clamp((product / (slope + 1e-3 * length)) * FLOW, MAX_FLOW)
}

const nextTone = (field, line) => {
    if (line.run <= 0) {
        line.tone = random() < FOLLOW ? field.tone : randomTone(field.tones)
        line.run = floor(between(2, 7))
    }
    line.run--
    return line.tone
}

/**
 * Move the colors by one frame, a line slides by one cell when its offset is
 * large enough: a tone goes out on one side, another comes in on the other.
 */
export const slideColors = (field, weights) => {
    const { cells, cols, rows } = field
    const previous = field.previous || weights
    field.previous = weights
    field.frame++
    if (field.frame % AXIS_DURATION === 0)
        field.axis = field.axis === 'x' ? 'y' : 'x'
    if (field.frame % TONE_DURATION === 0)
        field.tone = otherTone(field.tones, field.tone)

    const alongX = field.axis === 'x'
    const length = alongX ? cols : rows
    const step = alongX ? 1 : cols

    field.lines[field.axis].forEach((line, l) => {
        const at = (grid) => (i) => (alongX ? grid[l][i] : grid[i][l])
        const flow = lineFlow(at(weights), at(previous), length)
        line.speed += (line.drift + flow - line.speed) * INERTIA
        line.offset += line.speed
        if (abs(line.offset) < 1) return

        const way = sign(line.offset)
        line.offset -= way
        const start = alongX ? l * cols : l
        const last = length - 1
        for (let i = 0; i < last; i++) {
            const to = way > 0 ? last - i : i
            cells[start + to * step] = cells[start + (to - way) * step]
        }
        cells[start + (way > 0 ? 0 : last) * step] = nextTone(field, line)
    })
}
