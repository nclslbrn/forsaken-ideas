#!/usr/bin/env node
import { execFile } from 'node:child_process'
import { promisify } from 'node:util'
import { writeFile, rename, mkdir } from 'node:fs/promises'
import { dirname, resolve } from 'node:path'

const run = promisify(execFile)
const REMOTE_URL = 'https://codeberg.org/nclslbrn/forsaken-ideas'
const OUT = resolve(process.env.COMMITS_OUT ?? 'public/commits.json')
const LIMIT = Number(process.env.COMMITS_LIMIT ?? 0) // 0 = whole history
const REF = process.argv[2] ?? 'HEAD'

const STATUS = {
    A: 'added',
    M: 'modified',
    D: 'removed',
    R: 'renamed',
    C: 'added', // copied
    T: 'modified' // type change
}

const dirOf = (path) => path.split('/').slice(0, -1).join('/') || '/'

const projectOf = (path) => {
    const [root, name, ...rest] = path.split('/')
    // sketch/<project>/file.js -> "<project>"; files directly in sketch/ have no project
    if (root === 'sketch' && rest.length) return name
    return null
}

// \x1e starts a commit, \x1f separates fields: safe against any commit message
const FORMAT = '%x1e%H%x1f%an%x1f%aI%x1f%s'

const parseFiles = (lines) => {
    const folders = {}
    const projects = new Set()
    for (const line of lines) {
        const [code, ...paths] = line.split('\t')
        const path = paths[paths.length - 1]
        if (!code || !path) continue

        const project = projectOf(path)
        if (project) projects.add(project)
        ;(folders[dirOf(path)] ??= []).push({
            name: path.split('/').pop(),
            status: STATUS[code[0]] ?? 'modified'
        })
    }
    return { folders, projects: [...projects] }
}

const main = async () => {
    const args = [
        '-c',
        'core.quotepath=false', // keep accents/unicode in paths readable
        'log',
        REF,
        `--format=${FORMAT}`,
        '--name-status',
        ...(LIMIT ? [`-n${LIMIT}`] : [])
    ]
    const { stdout } = await run('git', args, {
        maxBuffer: 256 * 1024 * 1024
    })
    console.log('git command processed')
    const commits = stdout
        .split('\x1e')
        .slice(1)
        .map((chunk) => {
            const [header, ...rest] = chunk.split('\n')
            const [hash, author, date, message] = header.split('\x1f')
            const { folders, projects } = parseFiles(rest.filter(Boolean))
            return {
                sha: hash.slice(0, 7),
                url: `${REMOTE_URL}/commit/${hash}`,
                message,
                author,
                date,
                projects,
                folders
            }
        })

    // atomic write: a failed run never leaves a broken file
    await mkdir(dirname(OUT), { recursive: true })
    const tmp = `${OUT}.tmp`
    await writeFile(tmp, JSON.stringify(commits))
    await rename(tmp, OUT)
    console.log(`wrote ${commits.length} commits to ${OUT}`)

    // your upload script can be called here, e.g.:
    // await import('./upload.mjs')
}

main().catch((err) => {
    console.error(err.stack ?? err.message)
    if (err.stderr) console.error(err.stderr) // git's own error, if git log failed
    process.exit(1)
})
