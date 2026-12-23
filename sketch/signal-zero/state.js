import { pickRandom } from '@thi.ng/random'
import TEXTS from './TEXTS'
import RULES from './RULES'
import { createColorField } from './colorField'
import { createLetters } from './letters'
import animators from './animators'

const state = {
    // Evolving animation variables
    variations: {},
    // Tone of each cell, it evolves frame after frame
    colorField: null,
    // Letter of each cell, replaced one by one
    letters: null,
    // Animation being left { from, frame, duration }, null most of the time
    transition: null,
    // Constants sketch variable
    constants: {},
    // Functions to set/update variations values
    updateChoice: {
        animation: (incr = false) => {
            if (incr) {
                state.variations.animation =
                    (state.variations.animation + incr + animators.length) %
                    animators.length
            } else {
                state.variations.animation = Math.floor(
                    Math.random() * animators.length
                )
            }
            state.transition = null
            console.log('animation: ', state.variations.animation)
            state.variations.fontSize = animators[state.variations.animation]
        },
        text: () => {
            state.variations.text = pickRandom(TEXTS)
            console.log('text: ', state.variations.text)
        },
        rule: () => {
            state.variations.rule = pickRandom(RULES)

            console.log('rule: ', state.variations.rule)
        }
    },
    // The size is the one of the window, unless another one is given
    initstate: (size) => {
        const PX_RATIO = window.devicePixelRatio,
            SIZE =
                size ||
                [window.innerWidth, window.innerHeight].map((d) =>
                    PX_RATIO > 1 ? Math.floor(PX_RATIO * 0.75 * d) : d
                ),
            MARGIN = 60,
            MAX_COLS = Math.floor(SIZE[0] / 18),
            MAX_ROWS = Math.floor(SIZE[1] / 24),
            MAX_FPS = 24,
            FPS_INTERVAL = 1000 / MAX_FPS,
            NUM_FRAME = 180,
            BASE_SIZE = 54,
            WEIGHT = Math.max(...SIZE) > 1080 ? 2 : 1

        state.constants = {
            PX_RATIO,
            SIZE,
            MARGIN,
            MAX_COLS,
            MAX_ROWS,
            MAX_FPS,
            FPS_INTERVAL,
            NUM_FRAME,
            BASE_SIZE,
            WEIGHT,
            WAVE:
                '-/\\-/|v_____-/\\-///|\\__/\\---..___' +
                '-W\\//T\\/====  //\\___//  \\\\____  xx^yy' +
                '______________::::::::|||/\\___/..%..\\\\' +
                '== == === == == __ ____ _____ _____  []..'
        }
        state.colorField = createColorField(MAX_COLS, MAX_ROWS)
        const propToInit = Object.keys(state.updateChoice)
        propToInit.forEach((prop) => state.updateChoice[prop]())
        state.letters = createLetters(state.variations, state.constants)
    }
}

export default state
