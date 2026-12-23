import { blendWeights, harmonizedWeights } from './harmonize'
import { morphLetters, stepLetters } from './letters'
import animators from './animators'

// All durations are [min, max] numbers of frames (24 frames per second)
// Time an animation / a composition of letters stays before the next change
const ANIMATION_HOLD = [96, 336]
const LETTERS_HOLD = [120, 380]
// Time to go from one to the next
const ANIMATION_FADE = [96, 192]
const LETTERS_FADE = [96, 192]

const between = ([a, b]) => Math.round(a + Math.random() * (b - a))

/**
 * Animations and letters have their own random timers, a new one is only
 * scheduled once the previous transition is over.
 */
export const createSchedule = () => ({
    animation: between(ANIMATION_HOLD),
    letters: between(LETTERS_HOLD)
})

const changeAnimation = (state) => {
    const from = state.variations.fontSize
    const offset = 1 + Math.floor(Math.random() * (animators.length - 1))
    state.updateChoice.animation(offset)
    const duration = between(ANIMATION_FADE)
    state.transition = { from, frame: 0, duration }
    return duration + between(ANIMATION_HOLD)
}

const changeLetters = (state) => {
    state.updateChoice[Math.random() > 0.5 ? 'text' : 'rule']()
    const duration = between(LETTERS_FADE)
    morphLetters(state.letters, state.variations, state.constants, duration)
    return duration + between(LETTERS_HOLD)
}

/**
 * Count down to the next changes, and start them
 */
export const stepSchedule = (schedule, state) => {
    if (--schedule.animation <= 0) schedule.animation = changeAnimation(state)
    if (--schedule.letters <= 0) schedule.letters = changeLetters(state)
}

/**
 * Weights of the cells for the current frame, and progress of the transitions
 */
export const stepTransitions = (state, frame) => {
    stepLetters(state.letters)

    const { variations, constants, transition } = state
    const weights = harmonizedWeights(variations.fontSize, frame, constants)
    if (!transition) return weights

    transition.frame++
    if (transition.frame >= transition.duration) {
        state.transition = null
        return weights
    }
    return blendWeights(
        harmonizedWeights(transition.from, frame, constants),
        weights,
        transition.frame / transition.duration
    )
}
