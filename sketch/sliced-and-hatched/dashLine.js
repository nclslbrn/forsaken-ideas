import { dist2, mixN2 } from '@thi.ng/vectors'
import { SYSTEM } from '@thi.ng/random'

/**
 * Create dashes along a polyline (2+ points)
 * @param {Array} pts [[x, y], [x, y], ...]
 * @param {Number} step maximum dash length
 * @param {Number} mode 0: straight 1: random
 * @param {Object} rnd a @thi.ng/random generator (SYSTEM by default)
 *
 * @returns {Array} of dashes, each a polyline [[x, y], [x, y], ...]
 */
export default function (pts, step, mode, rnd = SYSTEM) {
    if (pts.length < 2) return []

    // cumulative arc length at each vertex
    const cum = [0]
    for (let i = 1; i < pts.length; i++) {
        cum.push(cum[i - 1] + dist2(pts[i - 1], pts[i]))
    }
    const total = cum[cum.length - 1]

    // point at arc-length d (d always increases, so seg only moves forward)
    let seg = 0
    const pointAt = (d) => {
        while (seg < pts.length - 2 && cum[seg + 1] < d) seg++
        const len = cum[seg + 1] - cum[seg]
        return mixN2(
            [],
            pts[seg],
            pts[seg + 1],
            len > 0 ? (d - cum[seg]) / len : 0
        )
    }

    const dashes = []
    let r = 0

    while (r < total) {
        const lineLength = Math.min(
            step * (mode === 0 ? 0.15 : 0.8 * (0.5 + rnd.float() * 0.5)),
            total - r
        )
        const s0 = r,
            s1 = r + lineLength

        const dash = [pointAt(s0)]
        // keep the original vertices that fall strictly inside the dash
        for (let i = seg + 1; i < pts.length && cum[i] < s1; i++) {
            if (cum[i] > s0) dash.push(pts[i])
        }
        dash.push(pointAt(s1))
        dashes.push(dash)

        // little jump between dashes
        r += lineLength + step * (mode === 0 ? 0.15 : 0.15 * rnd.float())
    }
    return dashes
}
