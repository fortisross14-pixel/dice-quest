// The only file that touches the artifact runtime (`window.claude`). On a page
// served anywhere else every capability is simply absent.

import type { SampleFn } from '../interp/types'

interface Runtime {
  use(name: string): Promise<unknown>
}

function runtime(): Runtime | null {
  if (typeof window === 'undefined') return null
  const claude = (window as unknown as { claude?: Runtime }).claude
  return claude && typeof claude.use === 'function' ? claude : null
}

/** True when the page runs inside a Claude artifact viewer. */
export function inArtifact(): boolean {
  return runtime() !== null
}

function use<T>(name: string): Promise<T | null> {
  const claude = runtime()
  if (!claude) return Promise.resolve(null)
  return claude.use(name).then((value) => (value ?? null) as T | null, () => null)
}

export const getSample = () => use<SampleFn>('sample')
export const getDb = () => use<DbApi>('db')
export const getUser = () => use<UserApi>('user')
export const getDownloads = () => use<DownloadsApi>('downloads')

// --- The small parts of the runtime's types this game uses -----------------------

export interface DocSnapshot {
  id: string
  exists: boolean
  data(): Record<string, unknown> | undefined
}

export interface DocRef {
  id: string
  get(): Promise<DocSnapshot>
  set(data: Record<string, unknown>): Promise<void>
  delete(): Promise<void>
  collection(path: string): CollectionRef
}

export interface CollectionRef {
  doc(id: string): DocRef
  get(): Promise<{ docs: DocSnapshot[] }>
}

export interface DbApi {
  doc(path: string): DocRef
  collection(path: string): CollectionRef
}

export interface UserApi {
  id(): Promise<string | null>
}

export interface DownloadsApi {
  save(file: { filename: string; data: string | Blob }): Promise<unknown>
}
