import { fileURLToPath, URL } from 'node:url'
import fs from 'node:fs'
import path from 'node:path'
import { defineConfig } from 'vite'
import createExternal from 'vite-plugin-external'
import { viteStaticCopy } from 'vite-plugin-static-copy'
import glsl from 'vite-plugin-glsl'

const hasAssets = fs.existsSync('sketch/{{src}}/assets')

// In dev, serve the shared /sketch/*.css and /sketch/fonts/* from the repo
// (sketch/ first, then public/sketch/), so index.html can link them
// root-relative without bundling them into every sketch.
const sharedSketchAssets = () => ({
    name: 'shared-sketch-assets',
    apply: 'serve',
    configureServer(server) {
        const roots = ['../../sketch/', '../../public/sketch/'].map((p) =>
            fileURLToPath(new URL(p, import.meta.url))
        )
        const types = {
            '.css': 'text/css',
            '.woff2': 'font/woff2',
            '.txt': 'text/plain'
        }
        server.middlewares.use((req, res, next) => {
            const match = req.url
                ?.split('?')[0]
                .match(/^\/sketch\/((?:fonts\/)?[\w.-]+\.(?:css|woff2|txt))$/)
            if (!match) return next()
            const file = roots
                .map((root) => path.join(root, match[1]))
                .find((f) => fs.existsSync(f))
            if (!file) return next()
            res.setHeader('Content-Type', types[path.extname(file)])
            res.setHeader('Cache-Control', 'no-cache')
            fs.createReadStream(file).pipe(res)
        })
    }
})

// https://vitejs.dev/config/
export default defineConfig({
    base: '/sketch/{{src}}/',
    publicDir: 'assets/',
    build: {
        rollupOptions: {
            output: {
                format: 'iife'
            }
        },
        outDir: '../../public/sketch/{{src}}/',
        emptyOutDir: true
    },
    plugins: [
        sharedSketchAssets(),
        createExternal({
            production: {
                externals: {
                    p5: 'p5',
                    fabric: 'fabric'
                }
            }
        }),
        viteStaticCopy({
            targets: [
                { src: 'capture.jpg', dest: '' },
                { src: 'thumbnail.webp', dest: '' },
                ...(hasAssets ? [{ src: 'assets/**', dest: 'assets' }] : [])
            ]
        }),
        glsl()
    ],
    resolve: {
        alias: {
            '@common': fileURLToPath(
                new URL('../../sketch-common', import.meta.url)
            )
        }
    }
})
