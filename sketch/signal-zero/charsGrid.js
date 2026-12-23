import { polyline } from '@thi.ng/geom'
import { getGlyphVector } from '@nclslbrn/plot-writer'
import { colorAt } from './colorField'
import { letterAt } from './letters'

// Part of the cell width used by the glyph
const GLYPH_WIDTH = 0.66
// Smallest track size, relative to the average one
const MIN_TRACK = 0.2
// Freedom of the cell heights, from 0 (straight rows, shared by every columns)
// to 1 (each column has its own row heights)
const FLEX = 1.0

/**
 * Split a length into adjacent tracks (columns or rows), sized by the mean
 * weight of their cells. The sum of the sizes is always equal to length.
 */
const tracks = (lines, length, offset) => {
    const means = lines.map(
        (line) => line.reduce((sum, w) => sum + w, 0) / line.length
    )
    const total = means.reduce((sum, m) => sum + m, 0)
    const average = length / lines.length
    let start = offset
    return means.map((mean) => {
        const share = total > 0 ? (mean / total) * length : average
        const size = average * MIN_TRACK + share * (1 - MIN_TRACK)
        const track = { start, size }
        start += size
        return track
    })
}

/**
 * Mix two lists of tracks which fill the same length, the result fills it too.
 */
const mixTracks = (a, b, amount, offset) => {
    let start = offset
    return a.map((track, i) => {
        const size = track.size * (1 - amount) + b[i].size * amount
        const mixed = { start, size }
        start += size
        return mixed
    })
}

/**
 * @param state the sketch state
 * @param weights rows of cell weights for the current frame
 */
export const charsGrid = (state, weights) => {
    const { MARGIN, SIZE } = state.constants
    const columns = weights[0].map((_, x) => weights.map((row) => row[x]))

    // Every row shares the same columns, that's what keeps the cells from
    // overlapping each other: inside its column a cell can take any height
    const cols = tracks(columns, SIZE[0] - MARGIN * 2, MARGIN)
    const height = SIZE[1] - MARGIN * 2
    const sharedRows = tracks(weights, height, MARGIN)
    const rows = columns.map((col) => {
        const ownRows = tracks(
            col.map((weight) => [weight]),
            height,
            MARGIN
        )
        return mixTracks(sharedRows, ownRows, FLEX, MARGIN)
    })
    const colsMax = columns.map((col) => Math.max(...col))
    const rowsMax = weights.map((row) => Math.max(...row))

    return weights.flatMap((line, y) =>
        line.flatMap((_, x) => {
            const [char, swap] = letterAt(state.letters, x, y)
            if (char === undefined || char === ' ' || swap < 0.01) return []
            // Local variations scale the glyph inside its cell (never above 1)
            const scale = Math.max(
                colsMax[x] ? weights[y][x] / colsMax[x] : 1,
                rowsMax[y] ? weights[y][x] / rowsMax[y] : 1
            )
            const width = cols[x].size * GLYPH_WIDTH * scale * swap
            // The more flexible the cell is, the more the glyph fills its height
            const row = rows[x][y]
            const glyphHeight = row.size * (scale + (1 - scale) * FLEX) * swap
            const stroke = colorAt(state.colorField, x, y)

            return getGlyphVector(
                char,
                [width, glyphHeight],
                [
                    cols[x].start + (cols[x].size - width) / 2,
                    row.start + (row.size - glyphHeight) / 2
                ]
            ).map((line) => polyline(line, { stroke }))
        })
    )
}
