<script lang="ts">
import type { Project } from '../project'
import DefaultCaptureImg from '@/components/DefaultCaptureImg.vue'
export default {
    components: { DefaultCaptureImg },
    props: {
        project: {
            type: Object as () => Project,
            required: true
        },
        seen: {
            type: Boolean,
            required: true
        },
        index: {
            type: Number
        }
    },
    data() {
        return { loaded: false }
    },
    methods: {
        onLoaded() {
            this.loaded = true
        }
    }
}
</script>
<template>
    <button
        @click.prevent="$emit('openProject', project.src)"
        class="project-preview"
    >
        <img
            v-if="seen"
            :class="loaded ? 'loaded' : 'loading'"
            :src="`./sketch/${project.src}/thumbnail.webp`"
            :alt="project.title"
            :key="project.src"
            @load="onLoaded"
        />
        <DefaultCaptureImg v-else class="placeholder" />
    </button>
</template>

<style scoped>
.project-preview {
    display: block;
    position: relative;
    overflow: hidden;
    box-shadow: var(--box-shadow-default);
    transition: all 0.03s linear;
}

.project-preview {
    border: 1px solid #ffffff00;
    background: linear-gradient(to bottom, var(--color-bg), var(--color-solid));
    padding: 0.5vw;
}

.project-preview:focus,
.project-preview:hover {
    box-shadow: var(--box-shadow-active);
}

.project-preview.active,
.project-preview:focus-visible {
    outline: none;
    border: 1px solid var(--color-primary);
}

.project-preview .placeholder {
    display: block;
    aspect-ratio: 1 / 1;
    width: auto;
    opacity: 0.75;
    min-height: 436px;
}

.project-preview img {
    float: left;
    max-height: 60vh;
    width: auto;
    opacity: 0;
    transition: all 350ms ease-in-out;
}

.project-preview img.loaded {
    opacity: 1;
}

.project-preview.active img.loaded,
.project-preview:hover img.loaded {
    opacity: 0.75;
}

.project-preview img::before,
.project-preview img::after {
    display: block;
    content: '';
    clear: both;
}
</style>
