const { abs, min, max, round, ceil, sqrt } = Math

// Common speed: mean change per frame, relative to the contrast of the animation
const SPEED = 0.065
// Slow animations are never played more than n times per loop
const MAX_REPEAT = 3
// Common contrast: standard deviation of the weights (in a 0-1 range)
const CONTRAST = 0.3
// Smallest weight, the biggest is 1
const MIN_WEIGHT = 0.2
// Number of frames used to blend the end of a loop with its start
const BLEND = 30
// Temporal smoothing, [frame offset, influence], it softens sudden flips
const SMOOTH = [
    [-4, 1 / 9],
    [-2, 2 / 9],
    [0, 3 / 9],
    [2, 2 / 9],
    [4, 1 / 9]
]

const cache = new WeakMap()

const safeWeight = (animator, x, y, frame, constants) => {
    const weight = abs(animator({ x, y, frame }, constants))
    return Number.isFinite(weight) ? weight : 0
}

/**
 * Sample an animator over its whole loop to find its mean, its deviation, and
 * the rate at which it should be played to move as fast as the others.
 */
const measure = (animator, constants) => {
    const { MAX_COLS, MAX_ROWS, NUM_FRAME } = constants
    const cached = cache.get(animator)
    if (cached?.cols === MAX_COLS && cached?.rows === MAX_ROWS) return cached

    // Odd steps, to not be in phase with the patterns based on power of two
    const stepX = ceil(MAX_COLS / 54) * 2 + 1,
        stepY = ceil(MAX_ROWS / 36) * 2 + 1
    let count = 0,
        sum = 0,
        squares = 0,
        change = 0,
        cells = 0,
        gap = 0

    for (let y = 0; y < MAX_ROWS; y += stepY) {
        for (let x = 0; x < MAX_COLS; x += stepX) {
            const at = (frame) => safeWeight(animator, x, y, frame, constants)
            for (let frame = 0; frame < NUM_FRAME; frame += 3) {
                const weight = at(frame)
                sum += weight
                squares += weight * weight
                change += abs(at(frame + 1) - weight)
                count++
            }
            gap += abs(at(NUM_FRAME) - at(0))
            cells++
        }
    }
    const mean = sum / count
    const deviation = sqrt(max(0, squares / count - mean * mean)) || 1
    const ratio = SPEED / max(change / count / deviation, 1e-6)
    const isLoop = gap / cells / deviation < 1e-3
    // A perfect loop can be repeated, everything else is played slower than
    // the original, which leaves some frames to blend its end with its start
    const repeat = isLoop && ratio > 0.75
    const rate = repeat
        ? min(MAX_REPEAT, max(1, round(ratio)))
        : min(ratio, NUM_FRAME / (NUM_FRAME + BLEND))

    const measured = {
        cols: MAX_COLS,
        rows: MAX_ROWS,
        mean,
        deviation,
        repeat,
        rate
    }
    cache.set(animator, measured)
    return measured
}

/**
 * List the [frame, influence] of the animator needed to draw a given frame
 */
const samples = (frame, { rate, repeat }, NUM_FRAME) =>
    SMOOTH.flatMap(([offset, influence]) => {
        const f = (frame + offset + NUM_FRAME) % NUM_FRAME
        if (repeat) return [[(f * rate) % NUM_FRAME, influence]]
        const start = NUM_FRAME - BLEND
        const main = (f + BLEND) * rate
        if (f <= start) return [[main, influence]]
        const mix = (f - start) / BLEND
        return [
            [main, influence * (1 - mix)],
            [(f - start) * rate, influence * mix]
        ]
    })

/**
 * Rows of cell weights (between MIN_WEIGHT and 1) for a given frame, with a
 * similar speed and contrast whatever the animator is.
 */
export const harmonizedWeights = (animator, frame, constants) => {
    const { MAX_COLS, MAX_ROWS, NUM_FRAME } = constants
    const measured = measure(animator, constants)
    const frames = samples(frame, measured, NUM_FRAME)

    return Array.from({ length: MAX_ROWS }, (_, y) =>
        Array.from({ length: MAX_COLS }, (_, x) => {
            const weight = frames.reduce(
                (sum, [f, influence]) =>
                    sum + safeWeight(animator, x, y, f, constants) * influence,
                0
            )
            const value =
                0.5 + ((weight - measured.mean) / measured.deviation) * CONTRAST
            return MIN_WEIGHT + (1 - MIN_WEIGHT) * min(1, max(0, value))
        })
    )
}

/**
 * Go from a grid of weights to another. Mixing two animations flattens their
 * contrast, dividing by the length of [a, b] keeps it steady.
 */
export const blendWeights = (from, to, progress) => {
    const b = progress ** 3 * (progress * (progress * 6 - 15) + 10)
    const a = 1 - b
    const gain = 1 / sqrt(a * a + b * b)
    const middle = (1 + MIN_WEIGHT) / 2
    return from.map((row, y) =>
        row.map((weight, x) => {
            const mix = (weight - middle) * a + (to[y][x] - middle) * b
            return min(1, max(MIN_WEIGHT, middle + mix * gain))
        })
    )
}
