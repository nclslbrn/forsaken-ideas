const { cos, floor, max, min, random, PI } = Math

// Number of frames a letter takes to shrink, change and grow back
const SWAP = 24

const composeLetters = ({ text, rule }, { MAX_COLS, MAX_ROWS, WAVE }) =>
    Array.from({ length: MAX_ROWS }, (_, y) => {
        const sample = `${text}${WAVE}`.split('').filter((_, x) => rule(x, y))
        return Array.from(
            { length: MAX_COLS },
            (_, x) => sample[x % sample.length]
        )
    })

export const createLetters = (variations, constants) => ({
    cells: composeLetters(variations, constants),
    // Letters to reach and frame at which each one starts to change
    next: null,
    delays: null,
    frame: 0,
    duration: 0
})

/**
 * Start to replace the letters, one by one, in a given number of frames
 */
export const morphLetters = (letters, variations, constants, duration) => {
    const spread = max(0, duration - SWAP)
    letters.next = composeLetters(variations, constants)
    letters.delays = letters.next.map((row) =>
        row.map(() => floor(random() * spread))
    )
    letters.frame = 0
    letters.duration = max(duration, SWAP)
}

export const stepLetters = (letters) => {
    if (!letters.next) return
    letters.frame++
    if (letters.frame < letters.duration) return
    letters.cells = letters.next
    letters.next = null
}

/**
 * @returns the letter of a cell and its scale (below 1 while it's changing)
 */
export const letterAt = ({ cells, next, delays, frame }, x, y) => {
    const current = cells[y][x]
    if (!next || next[y][x] === current) return [current, 1]
    const progress = min(1, max(0, (frame - delays[y][x]) / SWAP))
    return [
        progress < 0.5 ? current : next[y][x],
        // Slow start and slow end, null when the letter changes
        (1 + cos(progress * 2 * PI)) / 2
    ]
}
