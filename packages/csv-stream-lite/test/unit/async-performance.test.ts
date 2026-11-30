import { afterEach, describe, expect, it, vi } from 'vitest'
import { Csv } from '../../src/index.js'
import { ByteBuffer } from '../../src/byte-buffer.js'

async function* byteChunks(text: string, size: number) {
    const bytes = new TextEncoder().encode(text)
    for (let i = 0; i < bytes.length; i += size) {
        yield bytes.slice(i, i + size)
    }
}

async function* chunks(parts: string[]) {
    yield* parts
}

describe('large inputs', () => {
    afterEach(() => {
        vi.restoreAllMocks()
    })

    // A row is retried from its start whenever it is incomplete, so this
    // used to re-parse the cell once per 100-byte chunk (~200 s)
    it('reads a 2 MB cell arriving in small chunks with few refills', async () => {
        const refills = vi.spyOn(ByteBuffer.prototype, 'readStreamAsync')
        const cell = 'y'.repeat(2 * 1024 * 1024)
        const rows = await Csv.parseAsync(
            byteChunks(`a,b\n0,small\n1,"${cell}"\n2,after\n`, 100),
        )
        expect(rows).toEqual([
            { a: '0', b: 'small' },
            { a: '1', b: cell },
            { a: '2', b: 'after' },
        ])
        expect(refills.mock.calls.length).toBeLessThan(50)
    })

    // Compacting copied everything not yet consumed every 100 KB, which is
    // quadratic for input that is already fully buffered
    it('compacts a large fully buffered input only a few times', async () => {
        const rows = Array.from(
            { length: 50000 },
            (_, i) => `${i},name ${i},"City, ${i}",${'x'.repeat(60)}\n`,
        )
        const text = 'id,name,city,notes\n' + rows.join('')
        const compactions = vi.spyOn(ByteBuffer.prototype, 'compact')

        const parsed = await Csv.parseAsync(chunks([text]))
        expect(parsed).toHaveLength(rows.length)
        expect(compactions.mock.calls.length).toBeLessThan(20)

        compactions.mockClear()
        expect(Csv.parse(text)).toHaveLength(rows.length)
        expect(compactions.mock.calls.length).toBeLessThan(20)
    })

    it('keeps the buffer small when rows arrive one at a time', async () => {
        const rows = Array.from(
            { length: 20000 },
            (_, i) => `${i},${'x'.repeat(60)}\n`,
        )
        let peak = 0
        const refill = ByteBuffer.prototype.readStreamAsync
        vi.spyOn(ByteBuffer.prototype, 'readStreamAsync').mockImplementation(
            async function (this: ByteBuffer) {
                await refill.call(this)
                peak = Math.max(peak, this.length)
            },
        )
        const csv = new Csv(chunks(['id,v\n', ...rows]))
        let count = 0
        for await (const _ of csv.streamObjectsAsync()) count++
        expect(count).toBe(rows.length)
        expect(peak).toBeLessThan(300 * 1024)
    })
})
