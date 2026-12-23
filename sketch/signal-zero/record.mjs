/**
 * Render the sketch (autonomous mode) to a video, frame by frame.
 *
 *   node record.mjs --duration 30
 *   node record.mjs --duration 1200 --seed 1234
 *
 * The same seed (and code) gives the same video: a long one starts exactly
 * like a short test.
 */
import { createServer } from 'node:http'
import { spawn, spawnSync } from 'node:child_process'
import { mkdirSync, mkdtempSync, rmSync, existsSync, statSync } from 'node:fs'
import { homedir, tmpdir } from 'node:os'
import { dirname, join, resolve } from 'node:path'
import { fileURLToPath } from 'node:url'
import { parseArgs } from 'node:util'
import { build } from 'esbuild'

const { values } = parseArgs({
    options: {
        duration: { type: 'string', default: '30' }, // seconds
        fps: { type: 'string', default: '20' },
        width: { type: 'string', default: '1920' }, // size of the composition
        height: { type: 'string', default: '1080' },
        scale: { type: 'string', default: '2' }, // 2 = drawn in 4K
        seed: { type: 'string' },
        quality: { type: 'string', default: '12' }, // lower is better and bigger
        encoder: { type: 'string', default: 'auto' }, // auto, nvenc or x264
        out: { type: 'string', default: join(homedir(), 'Videos') },
        browser: { type: 'string', default: 'chromium' }
    }
})
const number = (name) => {
    const value = Number(values[name])
    if (!Number.isFinite(value) || value <= 0) {
        console.error(`--${name} should be a positive number`)
        process.exit(1)
    }
    return value
}
const [duration, fps, width, height, scale] = [
    'duration',
    'fps',
    'width',
    'height',
    'scale'
].map(number)
const seed = values.seed
    ? number('seed') >>> 0
    : Math.floor(Math.random() * 1e6) + 1
const frames = Math.round(duration * fps)
const outWidth = width * scale,
    outHeight = height * scale
if (outWidth % 2 || outHeight % 2) {
    console.error('width and height multiplied by scale should be even')
    process.exit(1)
}
const frameBytes = outWidth * outHeight * 4

const here = dirname(fileURLToPath(import.meta.url))
const outDir = resolve(values.out)
mkdirSync(outDir, { recursive: true })
const base = join(outDir, `signal-zero-${seed}-${duration}s-${outHeight}p`)
const master = `${base}-master.mkv`,
    share = `${base}.mp4`
for (const file of [master, share]) {
    if (existsSync(file)) {
        console.error(`${file} already exists, move it or change the seed`)
        process.exit(1)
    }
}

const bundle = await build({
    entryPoints: [join(here, 'recorder-page.js')],
    bundle: true,
    write: false,
    format: 'iife',
    logLevel: 'error'
})
// Math.random is replaced before the sketch is loaded (mulberry32)
const page = `<!doctype html><meta charset="utf-8"><title>Recorder</title>
<script>
window.RECORD = ${JSON.stringify({ width, height, scale, frames })}
let s = ${seed}
Math.random = () => {
    s = (s + 0x6d2b79f5) | 0
    let t = Math.imul(s ^ (s >>> 15), 1 | s)
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296
}
</script><script src="/sketch.js"></script>`

const color = [
    ...['-colorspace', 'bt709', '-color_primaries', 'bt709'],
    ...['-color_trc', 'bt709', '-color_range', 'tv']
]
// The graphic card encodes as well as x264 and much faster, in bigger files
const nvenc = (profile, quality) => [
    ...['-c:v', 'h264_nvenc', '-preset', 'p5', '-profile:v', profile],
    ...['-rc', 'constqp', '-qp', quality]
]
const x264 = (_, quality) => [
    ...['-c:v', 'libx264', '-preset', 'veryfast', '-crf', quality],
    ...['-x264-params', 'rc-lookahead=10', '-threads', '3']
]
const hasNvenc = () =>
    spawnSync('ffmpeg', [
        ...['-v', 'error', '-f', 'lavfi'],
        ...['-i', `color=s=${outWidth}x${outHeight}:r=${fps}:d=0.5`],
        ...['-pix_fmt', 'yuv444p', ...nvenc('high444p', '12')],
        ...['-f', 'null', '-']
    ]).status === 0
const useNvenc =
    values.encoder === 'nvenc' || (values.encoder === 'auto' && hasNvenc())
const codec = useNvenc ? nvenc : x264

const quality = number('quality')
const encoder = {
    child: spawn(
        'ffmpeg',
        [
            ...['-hide_banner', '-loglevel', 'error'],
            ...['-f', 'rawvideo', '-pix_fmt', 'rgba'],
            ...['-s', `${outWidth}x${outHeight}`, '-r', `${fps}`],
            // A 4K frame weighs 33 MB, don't let them pile up in memory
            ...['-thread_queue_size', '1', '-i', 'pipe:0'],
            '-filter_complex',
            '[0:v]scale=out_color_matrix=bt709:out_range=tv,format=yuv444p,' +
                'split[full][b];[b]format=yuv420p[light]',
            ...['-map', '[full]', ...codec('high444p', `${quality}`)],
            ...[...color, master],
            ...['-map', '[light]', ...codec('high', `${quality + 4}`)],
            ...[...color, '-movflags', '+faststart', share]
        ],
        { stdio: ['pipe', 'inherit', 'inherit'] }
    )
}
encoder.ended = new Promise((ok, ko) => {
    encoder.child.on('error', ko)
    encoder.child.on('close', (code) =>
        code === 0 ? ok() : ko(new Error(`ffmpeg stopped (${code})`))
    )
})
encoder.child.stdin.on('error', () => {})

let finish, fail
const recorded = new Promise((res, rej) => ((finish = res), (fail = rej)))
encoder.ended.then(
    () => fail(new Error('ffmpeg stopped too early')),
    (e) => fail(e)
)

const start = performance.now()
let next = 0
const progress = () => {
    const seconds = (performance.now() - start) / 1000
    const left = (seconds / next) * (frames - next)
    process.stdout.write(
        `${next}/${frames} frames, ${(next / seconds).toFixed(2)} per second, ` +
            `${Math.ceil(left / 60)} min left\n`
    )
}

const readBody = async (req) => {
    const chunks = []
    for await (const chunk of req) chunks.push(chunk)
    return Buffer.concat(chunks)
}

const server = createServer(async (req, res) => {
    try {
        if (req.method === 'GET') {
            const isScript = req.url === '/sketch.js'
            if (!isScript && req.url !== '/') return res.writeHead(404).end()
            res.setHeader(
                'Content-Type',
                isScript ? 'text/javascript' : 'text/html'
            )
            return res.end(isScript ? bundle.outputFiles[0].contents : page)
        }
        const body = await readBody(req)
        if (req.url === '/error') {
            fail(new Error(body.toString()))
        } else if (req.url === '/done') {
            if (next !== frames) throw new Error(`only ${next} frames received`)
            finish()
        } else {
            if (req.url !== `/frame/${next}` || body.length !== frameBytes)
                throw new Error(`unexpected frame ${req.url}, waited ${next}`)
            // Answer once ffmpeg took the frame, the page waits meanwhile
            await new Promise((ok, ko) =>
                encoder.child.stdin.write(body, (e) => (e ? ko(e) : ok()))
            )
            next++
            if (next % (fps * 5) === 0 || next === frames) progress()
        }
        res.end('ok')
    } catch (e) {
        res.writeHead(500).end(String(e))
        fail(e)
    }
})
await new Promise((ok) => server.listen(0, '127.0.0.1', ok))

console.log(
    `Seed ${seed}: ${frames} frames, ${outWidth}x${outHeight}, ${fps} fps, ` +
        `${useNvenc ? 'nvenc' : 'x264'}`
)
const profile = mkdtempSync(join(tmpdir(), 'signal-zero-'))
const browser = spawn(
    values.browser,
    [
        '--headless=new',
        '--no-first-run',
        '--disable-gpu',
        '--disable-extensions',
        `--user-data-dir=${profile}`,
        `http://127.0.0.1:${server.address().port}/`
    ],
    { stdio: 'ignore' }
)
browser.on('error', fail)
browser.on('exit', () => fail(new Error('the browser stopped too early')))
process.on('SIGINT', () => fail(new Error('interrupted')))

let failed = false
try {
    await recorded
} catch (e) {
    failed = true
    console.error(`Recording stopped after ${next} frames: ${e.message}`)
}
const closed = new Promise((ok) => {
    if (browser.exitCode !== null || browser.pid === undefined) ok()
    else browser.on('exit', ok)
})
browser.kill()
await closed
server.close()
server.closeAllConnections()

// The frames already received are kept, even if something failed
encoder.child.stdin.end()
await encoder.ended.catch((e) => {
    failed = true
    console.error(e.message)
})
// The browser can still be writing there for a moment, never fail for that
try {
    rmSync(profile, {
        recursive: true,
        force: true,
        maxRetries: 10,
        retryDelay: 200
    })
} catch {
    console.warn(`Could not remove the temporary folder ${profile}`)
}
if (failed) process.exit(1)

for (const file of [master, share])
    console.log(`${file} (${(statSync(file).size / 1e6).toFixed(1)} MB)`)
console.log(`Total: ${((performance.now() - start) / 60000).toFixed(1)} min`)
