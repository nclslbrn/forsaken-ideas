import { rect, group, svgDoc, asSvg, polyline, polygon } from '@thi.ng/geom'
// import '../framed-canvas.css'
import infobox from '../../sketch-common/infobox'
import handleAction from '../../sketch-common/handle-action'
import { downloadCanvas, downloadWithMime } from '@thi.ng/dl-asset'
import { draw } from '@thi.ng/hiccup-canvas'
import { convert, mul, quantity, NONE, mm, dpi, DIN_A3 } from '@thi.ng/units'
import { SFC32 } from '@thi.ng/random'
import { getRandSeed } from '../../sketch-common/random-seed'
import { seedFromHash } from '../grid-on-grid/seed-from-hash'
import { randomSplit } from './splitPoly'
import { inset, roundCorners } from './polyShape'
import { buildWavyHatch } from './hatch'
import modularGrid from './modular-grid'
import dashLine from './dashLine'
import { asemicWriting } from './asemic-writing'
import { polyToRect } from './polyToRect'

const DPI = quantity(96, dpi), // default settings in inkscape
    CSTM_FORMAT = quantity([297, 297], mm),
    SIZE = mul(CSTM_FORMAT, DPI).deref(),
    MARGIN = convert(mul(quantity(25, mm), DPI), NONE),
    ROOT = document.getElementById('windowFrame'),
    CANVAS = document.createElement('canvas'),
    CTX = CANVAS.getContext('2d'),
    PARAMS = new URLSearchParams(window.location.search)

/* Live params (to compute) */
let RND, settings, seed, width, height, drawElems
let firstRun = true

document.querySelector('#windowFrame').style.overflowY = 'auto'
ROOT.appendChild(CANVAS)

const updateUrl = () => {
    const url = new URL(window.location.href)
    url.searchParams.set('seed', seed)
    window.history.replaceState(null, '', url)
}

const init = () => {
    // URL seed only on first load, so the init button gives new drawings
    seed = firstRun && PARAMS.has('seed') ? PARAMS.get('seed') : getRandSeed()
    firstRun = false
    RND = new SFC32(seedFromHash(seed))
    width = SIZE[0] - MARGIN * 2
    height = SIZE[1] - MARGIN * 2
    CANVAS.width = SIZE[0]
    CANVAS.height = SIZE[1]

    settings = {
        gridNumDivision: RND.minmaxInt(8, 16),
        basePolyNumPoints: RND.minmaxInt(48, 72),
        sliceNumDivision: RND.minmaxInt(2, 4),
        hatchAngle: Array.from(Array(16)).map((_, i) => (i / 8) * Math.PI),
        ptPerLine: [RND.minmaxInt(4, 8), RND.minmaxInt(12, 24)],
        baseAmpPx: RND.minmaxInt(4, 12),
        amplitude: [RND.minmax(0.5, 1), RND.minmaxInt(1.5, 3)],
        numLayer: [RND.minmaxInt(1, 2), RND.minmaxInt(3, 4)],
        step: 7, //RND.minmaxInt(4, 12), // <- density pixel | plotter
        dashLength: [RND.minmaxInt(48, 64), RND.minmaxInt(96, 128)],
        signSize: [RND.minmaxInt(4, 12), RND.minmaxInt(12, 16)],
        emptyPartChance: 0.5,
        partWithWritingChance: 0.35,
        polygonContourChance: 0.35,
        padding: 4,
        radius: 4,
        lineWeight: 1
    }

    const gridCells = modularGrid(
        settings.gridNumDivision,
        [[MARGIN, MARGIN, width, height]],
        RND,
        width / height
    ).map(([x, y, w, h]) => [
        [x, y],
        [x + w, y],
        [x + w, y + h],
        [x, y + h]
    ])
    //.map((pts) => resample(polyline(pts), { dist: 12 }).points)

    // Poly subdivision -----------------------------------------------
    let pieces = gridCells // flat list of point arrays
    for (let i = 0; i < settings.sliceNumDivision; i++) {
        const next = []
        for (const pts of pieces) {
            const { parts } = randomSplit(pts, () => RND.float())
            next.push(...parts.filter((p) => p && p.length >= 3))
        }
        pieces = next
    }
    const padded = pieces.map((pts) =>
        inset(roundCorners(pts, settings.radius), settings.padding)
    )

    const parts = padded
        .map((pts) => inset(pts, settings.padding))
        .filter(Boolean)

    const paths = []

    parts.forEach((part) => {
        if (RND.float() < settings.emptyPartChance) {
            if (RND.float() < settings.partWithWritingChance) {
                const rect = polyToRect(part)
                paths.push(...asemicWriting(rect, settings.signSize))
            } else if (RND.float() < settings.polygonContourChance) {
                paths.push(polygon(part))
            }
        } else {
            const hatches = buildWavyHatch(part, RND, settings)
                .flat()
                .filter((pts) => pts.length > 1)

            if (hatches.length) {
                const dashed = hatches.map((pts) =>
                    dashLine(pts, RND.minmaxInt(...settings.dashLength), 1, RND)
                )
                paths.push(...dashed.flat())
            }
        }
    })
    // console.log(`seed: ${seed}\nshapes: ${parts.length}`)
    drawElems = [
        rect(SIZE, { fill: '#ececec' }),
        group(
            {
                stroke: '#111',
                fill: 'none',
                weight: settings.lineWeight,
                strokeLinejoin: 'round',
                strokeLinecap: 'round'
            },
            paths.map((pts) => polyline(pts))
        )
    ]

    draw(CTX, group({}, drawElems))
    updateUrl()
}

init()
window.init = init

window['exportJPG'] = () => {
    downloadCanvas(CANVAS, `Sliced-and-hatched-${seed}`, 'jpeg', 1)
}
window['exportSVG'] = () => {
    downloadWithMime(
        `Sliced-and-hatched-${seed}.svg`,
        asSvg(
            svgDoc(
                {
                    width: SIZE[0],
                    height: SIZE[1],
                    viewBox: `0 0 ${SIZE[0]} ${SIZE[1]}`
                },
                // no background rect in the plot file
                group({}, drawElems.slice(1))
            )
        )
    )
}

document.addEventListener('keydown', (event) => {
    switch (event.key) {
        case ' ':
            init()
            break
        default:
            console.log('key event', event.key)
            break
    }
})

window.infobox = infobox
handleAction()
