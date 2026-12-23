// Page opened by record.mjs: draws the frames one after the other and waits
// for each one to be encoded, so none of them can be dropped.
import { group } from '@thi.ng/geom'
import { draw } from '@thi.ng/hiccup-canvas'
import { composeFrame } from './composeFrame'
import { createSchedule } from './autonomous'
import state from './state'

const { width, height, scale, frames } = window.RECORD

const post = async (url, body) => {
    const res = await fetch(url, { method: 'POST', body })
    if (!res.ok) throw new Error(`${url}: ${res.status} ${await res.text()}`)
}

const record = async () => {
    state.initstate([width, height])
    const schedule = createSchedule()
    const canvas = document.createElement('canvas')
    canvas.width = width * scale
    canvas.height = height * scale
    const ctx = canvas.getContext('2d', {
        alpha: false,
        willReadFrequently: true
    })
    ctx.scale(scale, scale)

    let sent = Promise.resolve()
    for (let i = 0; i < frames; i++) {
        const frame = i % state.constants.NUM_FRAME
        draw(ctx, group({}, composeFrame(state, frame, schedule)))
        const { data } = ctx.getImageData(0, 0, canvas.width, canvas.height)
        // The next frame is drawn while this one is sent, never more than one
        await sent
        sent = post(`/frame/${i}`, data)
        // Handled by the await above, this only avoids an early warning
        sent.catch(() => {})
    }
    await sent
    await post('/done')
}

record().catch((e) => post('/error', String(e?.stack || e)))
