export const polyToRect = (pts) => {
    let minX = Infinity,
        minY = Infinity,
        maxX = -Infinity,
        maxY = -Infinity
    for (const [x, y] of pts) {
        if (x < minX) minX = x
        if (y < minY) minY = y
        if (x > maxX) maxX = x
        if (y > maxY) maxY = y
    }
    return [
        [minX, minY],
        [maxX - minX, maxY - minY]
    ]
}
