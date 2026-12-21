<script lang="ts">
import { defineComponent } from 'vue'
import type { Project, Sorting, Params } from './project'
import { queryUrlParams, setUrlParams } from './methods/params'
import OrderForm from './components/OrderForm.vue'
import ProjectCapture from './components/ProjectCapture.vue'
import ScrollIndicator from './components/ScrollIndicator.vue'
import ProjectCaption from './components/ProjectCaption.vue'
import AboutThisSite from './components/AboutThisSite.vue'
import { isoDate } from './isoDate'

interface AppData {
    projects: Project[]
    currProjectIndex: number
    prevClicked: number
    whatsThis: boolean
    params: Params
    observer: IntersectionObserver | null
    navButtonOccurs: boolean
    projectSeen: Array<string>
}
export default defineComponent({
    components: {
        OrderForm,
        ProjectCapture,
        ScrollIndicator,
        ProjectCaption,
        AboutThisSite
    },
    emits: ['mouseenter'],
    data(): AppData {
        return {
            projects: [],
            currProjectIndex: 0,
            prevClicked: -1,
            whatsThis: false,
            params: {
                sorting: 'date',
                asc: false
            },
            observer: null,
            navButtonOccurs: false,
            projectSeen: []
        }
    },
    mounted() {
        /*
         * Read URL params and modify state if need
         * then query sketches
         */
        this.queryUrlParams()
        fetch(`sketch/index.json?cache=${isoDate()}`)
            .then((response) => response.json())
            .then((data) => {
                this.projects = data.filter((d: Project) => d !== undefined)
                // sortProjectBy() also sets up the IntersectionObserver
                this.sortProjectBy(this.params.sorting as Sorting)
                const prevSrcHash = window.location.hash.substring(1)
                const prevIndex = this.projects.findIndex(
                    (p: Project) => p.src === prevSrcHash
                )
                if (prevIndex >= 0) {
                    // coming back from a sketch: bring it back to the center
                    // (locks the observer so it doesn't select another one)
                    this.prevClicked = prevIndex
                    this.setCurrentProject(prevIndex)
                    this.scrollToCurrProject('instant')
                }
            })
    },
    watch: {
        /**
         * The wall is destroyed while the about panel is open (v-if):
         * observe the new capture elements once it is rendered again
         */
        whatsThis(open: boolean) {
            if (open) {
                this.observer?.disconnect()
                this.observer = null
            } else {
                this.addObserver()
                this.scrollToCurrProject('instant')
            }
        }
    },
    beforeUnmount() {
        this.observer?.disconnect()
    },
    methods: {
        /**
         * Sort projects
         * @param prop a property of Project (title|date|topic)
         */
        sortProjectBy: function (prop: Sorting): void {
            const d = [...this.projects]
            if (this.params.asc) {
                this.projects = d.sort((a, b) => (a[prop] < b[prop] ? -1 : 1))
            } else {
                this.projects = d.sort((a, b) => (a[prop] > b[prop] ? -1 : 1))
            }
            this.params.sorting = prop
            this.setUrlParams({ sorting: prop })
            this.addObserver()
        },
        /**
         * Reverse the projects array
         */
        sortInverse: function (): void {
            this.params.asc = !this.params.asc
            this.sortProjectBy(this.params.sorting as Sorting)
            this.setUrlParams({ asc: this.params.asc ? '1' : '0' })
        },
        /**
         * Read URL params
         */
        queryUrlParams: function (): void {
            this.params = queryUrlParams(this.params)
        },
        /**
         * Set URL params
         * @param params with an object of {paramKey: paramValue}
         */
        setUrlParams: function (params: { [key: string]: string }): void {
            setUrlParams(params)
        },
        /**
         * Make vertical scroll horizontal
         * @param event
         */
        onWheel(event: WheelEvent) {
            this.$nextTick(
                () =>
                    ((this.$refs.theWall as HTMLElement).scrollLeft +=
                        event.deltaY)
            )
        },
        /**
         * Add project title slug when it appears on screeen
         */
        setCurrentProject(projectIndex: number) {
            this.currProjectIndex = projectIndex
            if (!this.projectSeen.includes(this.projects[projectIndex].src)) {
                this.projectSeen.push(this.projects[projectIndex].src)
            }
        },
        /**
         * Add IntersectionObserver to set the current capture/project
         * (Highlighted and described in <ProjectCaption/>)
         */
        async addObserver() {
            await this.$nextTick()
            // never stack observers: drop the previous one first
            this.observer?.disconnect()
            this.observer = null
            const wall = this.$refs.theWall as HTMLElement | undefined
            if (!wall) return // wall not rendered (about panel open)

            const captures = Array.from(
                wall.querySelectorAll('.project-preview')
            )
            // the root is shrunk to a vertical line at the center of the
            // wall: the capture crossing that line is the current project,
            // whatever its size or the screen width
            const options: IntersectionObserverInit = {
                root: wall,
                rootMargin: '0px -50% 0px -50%',
                threshold: 0
            }
            const callback: IntersectionObserverCallback = (entries) => {
                // ignore the captures crossed by a nav button smooth scroll
                if (this.navButtonOccurs) return
                entries.forEach((entry) => {
                    if (entry.isIntersecting) {
                        this.setCurrentProject(captures.indexOf(entry.target))
                    }
                })
            }
            this.observer = new IntersectionObserver(callback, options)
            captures.forEach((elem) => this.observer?.observe(elem))
        },
        /**
         * The first and last captures may never reach the center line:
         * select them when the wall is scrolled to its edges
         */
        onWallScroll() {
            if (this.navButtonOccurs || !this.projects.length) return
            const wall = this.$refs.theWall as HTMLElement
            if (wall.scrollLeft <= 1) {
                this.setCurrentProject(0)
            } else if (
                wall.scrollLeft + wall.clientWidth >=
                wall.scrollWidth - 1
            ) {
                this.setCurrentProject(this.projects.length - 1)
            }
        },
        openProject(src: string) {
            window.history.pushState(null, '', `#${src}`)
            window.location.href = `./sketch/${src}/`
        },
        prevProj() {
            if (this.currProjectIndex > 0) {
                this.setCurrentProject(this.currProjectIndex - 1)
                this.prevClicked = this.currProjectIndex
                this.scrollToCurrProject()
            }
        },
        nextProj() {
            if (this.currProjectIndex < this.projects.length - 1) {
                this.setCurrentProject(this.currProjectIndex + 1)
                this.prevClicked = this.currProjectIndex
                this.scrollToCurrProject()
            }
        },
        async scrollToCurrProject(behavior: ScrollBehavior = 'smooth') {
            this.navButtonOccurs = true
            await this.$nextTick()
            const wall = this.$refs.theWall as HTMLElement | undefined
            const target =
                wall?.querySelectorAll('.project-preview')[
                    this.currProjectIndex
                ]
            if (!wall || !target) {
                this.navButtonOccurs = false
                return
            }
            // release the lock once the scroll has really ended
            // (scrollend, with a timeout for browsers without it)
            let fallback = 0
            const release = () => {
                clearTimeout(fallback)
                wall.removeEventListener('scrollend', release)
                this.navButtonOccurs = false
            }
            wall.addEventListener('scrollend', release)
            fallback = window.setTimeout(release, 1000)
            target.scrollIntoView({
                behavior,
                inline: 'center',
                block: 'nearest'
            })
        },
        padNumber(x: number, leadingZero: number) {
            return String(x).padStart(leadingZero, '0')
        }
    }
})
</script>
<template>
    <main>
        <!-- The wall : Vertical scrolling div -->
        <div
            class="the-wall"
            v-if="!whatsThis"
            ref="theWall"
            @wheel.prevent="onWheel"
            @scroll.passive="onWallScroll"
        >
            <header>
                <h1 lang="en">
                    Forsa&shy;ken ideas
                    <span>{{ projects.length }}&#8594;</span>
                </h1>
            </header>
            <ProjectCapture
                v-for="(item, index) in projects"
                v-bind:key="index"
                :class="index === currProjectIndex ? 'active' : ''"
                :autofocus="index === prevClicked"
                :project="item"
                :index="index"
                @mouseover="setCurrentProject(index)"
                @focus="setCurrentProject(index)"
                @openProject="openProject"
                :seen="projectSeen.includes(item.src)"
            />
        </div>
        <Transition name="slideDown">
            <AboutThisSite v-if="whatsThis" :project-count="projects.length" />
        </Transition>
        <!-- A component which indicates the x progression of the viewport in the wall  -->
        <ScrollIndicator :count="projects.length" :current="currProjectIndex" />

        <div class="row">
            <ProjectCaption
                v-if="projects[currProjectIndex] !== undefined"
                :project="projects[currProjectIndex]"
                @openProject="openProject"
            />

            <div class="ui">
                <nav>
                    <ul>
                        <li>
                            <span class="meta-label">Project</span>
                            <label class="projectIdx"
                                >{{ padNumber(currProjectIndex + 1, 3) }} /
                                {{ projects.length }}</label
                            >
                        </li>
                        <li>
                            <button
                                aria-label="Previous project"
                                :disabled="currProjectIndex === 0"
                                @click="prevProj"
                            >
                                <svg class="icon icon-chevron-left">
                                    <use xlink:href="#icon-chevron-left"></use>
                                </svg>
                            </button>
                        </li>
                        <li>
                            <button
                                aria-label="Next project"
                                :disabled="
                                    currProjectIndex >= projects.length - 1
                                "
                                @click="nextProj"
                            >
                                <svg class="icon icon-chevron-right">
                                    <use xlink:href="#icon-chevron-right"></use>
                                </svg>
                            </button>
                        </li>
                    </ul>
                </nav>
                <OrderForm
                    :params="params"
                    @sortInverse="sortInverse"
                    @sortProjectBy="sortProjectBy"
                />
            </div>

            <footer>
                <span>
                    <p>Nicolas Lebrun</p>
                    <p>MIT License</p>
                </span>
                <button id="toggleAbout" @click="whatsThis = !whatsThis">
                    {{ whatsThis ? '×' : 'INFO' }}
                </button>
            </footer>
        </div>
    </main>
</template>

<style scoped>
.the-wall,
#about {
    height: 88cqh;
    flex-grow: 1;
}

.the-wall::-webkit-scrollbar {
    display: none;
}

.the-wall > * {
    flex: 0 0 260px;
    margin: 0 2.5em;
    max-width: 100%;
}

.the-wall button.project-preview > img {
    max-height: 90%;
    width: auto;
}

.row {
    background: var(--color-bg);
}

@media screen and (max-width: 1080px) {
    .the-wall header {
        max-width: 60vw;
    }

    .the-wall header h1 {
        text-align: left;
        --fs-display: 18vw;
        word-wrap: break-word;
        overflow-wrap: break-word;
    }

    .ui {
        display: none;
    }

    footer span {
        display: none;
    }
}

@media screen and (min-width: 900px) {
    .the-wall > * {
        flex: 0 0 auto;
        max-width: 35%;
    }
    .row .project-caption {
        flex-basis: 58.33%;
    }
    .row .ui {
        flex-basis: 25%;
    }

    .row footer {
        flex-basis: 16.66%;
    }
}

#about {
    overflow-y: auto;
}

.ui nav {
    border-right: 1px solid var(--color-border);
}

.ui nav ul {
    display: flex;
    flex-flow: row nowrap;
    justify-content: space-around;
    padding: 0;
    list-style-type: none;
    width: 100%;
}

.ui nav ul li:first-child {
    flex-grow: 1;
}

.ui nav ul li {
    border-right: 1px solid var(--color-border);
}

.ui nav ul li button svg {
    margin: -0.25em;
    width: 1.5em;
    height: 1.5em;
    vertical-align: middle;
}

.ui nav ul li button:hover:not(:disabled) svg {
    fill: var(--color-primary);
}

.ui nav ul li:last-child {
    border-right: none;
}

footer {
    display: flex;
    flex-flow: row nowrap;
    align-items: center;
    flex-basis: 2.6em;
    justify-content: space-around;
}

@media screen and (min-width: 900px) {
    footer {
        flex-basis: auto;
    }
}

footer span {
    padding: 1em;
}

footer span p {
    margin: 0;
}

button#toggleAbout {
    padding: 0.25em;
    color: var(--color-text);
    font-size: var(--fs-lg);
    background: none;
    writing-mode: vertical-rl;
    text-orientation: mixed;
}

button#toggleAbout:hover,
button#toggleAbout:focus {
    color: var(--color-primary);
}
</style>
