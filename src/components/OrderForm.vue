<script lang="ts">
import { type Params } from '../project.d'
import { type PropType } from 'vue'
export default {
    name: 'OrderForm',
    props: {
        params: {
            type: Object as PropType<Params>,
            required: true
        }
    }
}
</script>
<template>
    <form id="order-grid">
        <span class="meta-label">sort</span>
        <button
            :class="{ active: params.sorting === 'title' }"
            @click.prevent="$emit('sortProjectBy', 'title')"
        >
            title
        </button>
        <button
            :class="{ active: params.sorting === 'date' }"
            @click.prevent="$emit('sortProjectBy', 'date')"
        >
            date
        </button>
        <button
            :class="{ active: params.sorting === 'topic' }"
            @click.prevent="$emit('sortProjectBy', 'topic')"
        >
            topic
        </button>
        <button
            :aria-label="`Order: ${params.asc ? 'ascending' : 'descending'}`"
            @click.prevent="$emit('sortInverse')"
        >
            {{ params.asc ? '↑ asc' : '↓ desc' }}
        </button>
    </form>
</template>
<style scoped>
form {
    display: flex;
    align-items: center;
    height: var(--bar-cell-h);
    padding: 0 1em;
    width: 100%;
    white-space: nowrap;
    border-top: 1px solid var(--color-border);
    border-right: 1px solid var(--color-border);
}

@media screen and (min-width: 800px) {
    form button {
        position: relative;
        padding: 0.5em 0;
        margin-left: 1em;
        font-size: inherit;
        border: none;
    }

    form button:hover,
    form button:focus {
        text-decoration: none;
    }

    form button::before {
        content: ' ';
        float: left;
    }

    form button::after {
        content: ' ';
        float: right;
    }

    form button.active::before {
        content: '[';
    }

    form button.active::after {
        content: ']';
    }
}
</style>
