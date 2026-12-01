import { cubic, vertices } from '@thi.ng/geom'
import { SYSTEM } from '@thi.ng/random'

/**
 * Catmull-Rom -> chain of cubic Bézier segments passing through `pts`.
 * @param {number[][]} pts
 * @param {number} tension  1 = regular Catmull-Rom, 0 = straight lines
 * @returns {number[][][]}  [[a, c1, c2, b], ...]
 */
const smoothSegments = (pts, tension = 1) => {
    const k = tension / 6
    const n = pts.length
    const segs = []
    for (let i = 0; i < n - 1; i++) {
        const p0 = pts[Math.max(i - 1, 0)]
        const p1 = pts[i]
        const p2 = pts[i + 1]
        const p3 = pts[Math.min(i + 2, n - 1)]
        segs.push([
            p1,
            [p1[0] + (p2[0] - p0[0]) * k, p1[1] + (p2[1] - p0[1]) * k],
            [p2[0] - (p3[0] - p1[0]) * k, p2[1] - (p3[1] - p1[1]) * k],
            p2
        ])
    }
    return segs
}

/**
 * Fill a rectangle with asemic writing.
 *
 * @param {{pos: number[], size: number[]}} rect  zone to write in (thi.ng Rect or any {pos, size})
 * @param {number[]} signSize                     [width, height] of one "letter" (also the line height)
 * @param {object} [opts]
 * @param {import('@thi.ng/random').IRandom} [opts.rnd]  random generator (use `new XsAdd(seed)` for reproducible output)
 * @param {number} [opts.breakProb=0.2]           chance of a word gap (pen lift) after a sign
 * @param {number} [opts.skipLineProb=0.2]        chance of an empty line (paragraph gap)
 * @param {number} [opts.res=12]                  samples per Bézier segment
 * @param {number} [opts.tension=1]               curve smoothing (0 = polygonal)
 * @returns {number[][][]}                        array of polylines (each an array of [x, y])
 */
export const asemicWriting = (
    rect,
    signSize,
    {
        rnd = SYSTEM,
        breakProb = 0.2,
        skipLineProb = 0.1,
        res = 12,
        tension = 1.5
    } = {}
) => {
    const [[x0, y0], [w, h]] = rect
    const [sw, sh] = signSize

    const lines = []
    let current = []
    let dx = 0
    let dy = 0

    const flush = () => {
        if (current.length > 1) lines.push(current)
        current = []
    }

    // one sign = a smooth curve through 3-4 random points inside its cell,
    // starting from the pen position so strokes connect like in the p5 version
    const writeSign = () => {
        const count = rnd.minmaxInt(3, 5) // 3 or 4
        const pts = []
        if (current.length) pts.push(current[current.length - 1])
        for (let i = 0; i < count; i++) {
            pts.push([
                x0 + dx + sw * 0.5 + (rnd.float() - 0.5) * sw * 0.9,
                y0 + dy + sh * 0.5 + (rnd.float() - 0.5) * sh * 0.35
            ])
        }
        smoothSegments(pts, tension).forEach(([a, b, c, d], i) => {
            const pl = vertices(cubic(a, b, c, d), res)
            // avoid duplicating the joint point between segments
            current.push(...(current.length ? pl.slice(1) : pl))
        })
    }

    while (dy + sh <= h) {
        if (dx + sw <= w) {
            if (rnd.float() > breakProb) {
                writeSign()
            } else {
                flush() // pen up: word gap
            }
            dx += sw
        } else {
            // end of line
            flush()
            if (rnd.float() < skipLineProb) dy += sh
            dy += sh
            dx = 0
        }
    }
    flush()
    return lines
}
