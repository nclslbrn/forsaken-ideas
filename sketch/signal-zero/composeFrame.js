import { rect, group } from '@thi.ng/geom'
import { charsGrid } from './charsGrid'
import { stepSchedule, stepTransitions } from './autonomous'
import { slideColors } from './colorField'

/**
 * Move the sketch by one frame, shared by the live sketch and the recorder.
 * The colors never come back to their start, they stay still in static mode
 * (without schedule) to keep its loop perfect.
 *
 * @returns the shapes to draw
 */
export const composeFrame = (state, frame, schedule = null) => {
    const { SIZE, WEIGHT } = state.constants
    if (schedule) stepSchedule(schedule, state)
    const weights = stepTransitions(state, frame)
    if (schedule) slideColors(state.colorField, weights)
    return [
        rect(SIZE, { fill: state.colorField.background }),
        group(
            {
                weight: WEIGHT,
                strokeLinejoin: 'round',
                strokeLinecap: 'round'
            },
            charsGrid(state, weights)
        )
    ]
}
