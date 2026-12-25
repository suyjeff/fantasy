import worker from '../../workers/grades/src/index'

/** A fake of the worker's one KV namespace, keeping what was put, its metadata and how long it was told to live. */
export const fakeKV = () => {
  const store = new Map<string, { value: string | ArrayBuffer; ttl?: number; metadata?: unknown }>()
  return {
    store,
    async get(key: string, type?: string) {
      const hit = store.get(key)
      if (!hit) return null
      return type === 'json' ? JSON.parse(hit.value as string) : hit.value
    },
    async put(key: string, value: string | ArrayBuffer, opts?: { expirationTtl?: number; metadata?: unknown }) {
      store.set(key, { value, ttl: opts?.expirationTtl, metadata: opts?.metadata })
    },
    async list({ prefix = '' }: { prefix?: string } = {}) {
      return { keys: [...store].filter(([name]) => name.startsWith(prefix)).map(([name, v]) => ({ name, metadata: v.metadata })), list_complete: true }
    },
    async delete(key: string) {
      store.delete(key)
    },
  }
}
export type FakeEnv = { GRADES: ReturnType<typeof fakeKV> }

/** The bytes of a PNG with the preview card's header and trailer; the pixels are not needed to be checked. */
export const png = (w = 1200, h = 630, pad = 0) => {
  const out = new Uint8Array(8 + 25 + pad + 12)
  out.set([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a], 0)
  const dv = new DataView(out.buffer)
  dv.setUint32(8, 13)
  out.set([0x49, 0x48, 0x44, 0x52], 12)
  dv.setUint32(16, w)
  dv.setUint32(20, h)
  out.set([0x00, 0x00, 0x00, 0x00, 0x49, 0x45, 0x4e, 0x44, 0xae, 0x42, 0x60, 0x82], out.length - 12)
  return out
}
export const b64 = (b: Uint8Array) => Buffer.from(b).toString('base64')

const HOST = 'https://ff-grades.example.workers.dev'
let n = 0
/** Posts to one endpoint as the app would, each time from a new address unless one is given (the worker limits by address). */
export const postTo =
  (path: string) =>
  (env: FakeEnv, body: unknown, init: { origin?: string | null; ip?: string; headers?: Record<string, string> } = {}) => {
    const text = typeof body === 'string' ? body : JSON.stringify(body)
    return worker.fetch(
      new Request(HOST + path, {
        method: 'POST',
        // A length is required up front: the share endpoints read nothing without one.
        headers: { 'content-type': 'application/json', 'content-length': String(new TextEncoder().encode(text).length), origin: init.origin === undefined ? 'https://ff.sujeff.com' : (init.origin ?? ''), 'cf-connecting-ip': init.ip ?? `10.0.0.${++n}`, ...init.headers },
        body: text,
      }),
      env as never,
    )
  }
export const get = (env: FakeEnv, path: string, ua = 'Mozilla/5.0 (iPhone) Safari', headers: Record<string, string> = {}) => worker.fetch(new Request(HOST + path, { headers: { 'user-agent': ua, ...headers } }), env as never)
