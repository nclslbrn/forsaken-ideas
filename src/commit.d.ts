export type FileStatus = 'added' | 'modified' | 'removed' | 'renamed'

export interface CommitFile {
    name: string
    status: FileStatus
}

export interface Commit {
    sha: string
    url: string
    message: string
    author: string
    date: string // ISO 8601
    projects?: string[]
    folders: Record<string, CommitFile[]>
}

export type Mode = 'week' | 'month'

export interface Bucket {
    key: string
    start: Date
    commits: Commit[]
}

interface AsciiRow {
    id: number
    y: string // y-axis label, already padded
    cells: string[] // one character per period
}
