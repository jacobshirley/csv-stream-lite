import { describe, expect, it } from 'vitest'
import { Csv } from '../../src/index.js'
import { ByteBuffer } from '../../src/byte-buffer.js'

async function* byteChunks(text: string, size: number) {
    const bytes = new TextEncoder().encode(text)
    for (let i = 0; i < bytes.length; i += size) {
        yield bytes.slice(i, i + size)
    }
}

/** A small buffer, so the first data row needs several refills */
function smallBuffer(text: string, chunkSize: number): ByteBuffer {
    const buffer = new ByteBuffer(byteChunks(text, chunkSize))
    buffer.maxBufferSize = 8
    return buffer
}

describe('header row when the first data row needs more input', () => {
    it('does not read the header row as data (large first cell)', async () => {
        const cell = 'y'.repeat(200 * 1024)
        const rows = await Csv.parseAsync(
            byteChunks(`a,b\n1,"${cell}"\n2,x\n`, 64 * 1024),
        )
        expect(rows).toEqual([
            { a: '1', b: cell },
            { a: '2', b: 'x' },
        ])
    })

    it('does not read the header row as data (small buffer)', async () => {
        const text = 'name,city\nAlice,"Paris, France"\nBob,Berlin\n'
        for (const size of [1, 3, 64]) {
            expect(await Csv.parseAsync(smallBuffer(text, size))).toEqual([
                { name: 'Alice', city: 'Paris, France' },
                { name: 'Bob', city: 'Berlin' },
            ])
        }
    })

    it('reports the right row number after retries', async () => {
        const text = 'a,b\n1,2\n3,4,5\n'
        await expect(
            new Csv(smallBuffer(text, 2), { strictColumns: true }).readAsync(),
        ).rejects.toThrow(/row 3/)
    })

    it('handles a header-only input', async () => {
        expect(await Csv.parseAsync(smallBuffer('a,b\n', 1))).toEqual([])
    })

    it('reads every row when there is no header row', async () => {
        const text = '1,2\n3,4\n'
        const csv = new Csv(smallBuffer(text, 1), {
            headers: ['x', 'y'],
            readHeaders: false,
        })
        expect(await csv.readAsync()).toEqual([
            { x: '1', y: '2' },
            { x: '3', y: '4' },
        ])
    })
})

describe('UTF-8 BOM when the read after it needs more input', () => {
    const BOM = new Uint8Array([0xef, 0xbb, 0xbf])
    const encoder = new TextEncoder()

    /** The BOM, then the rest of the text in chunks of the given size */
    async function* bomThenChunks(text: string, size: number) {
        yield BOM
        yield* byteChunks(text, size)
    }

    function bomBuffer(text: string, size: number): ByteBuffer {
        const buffer = new ByteBuffer(bomThenChunks(text, size))
        buffer.maxBufferSize = 1
        return buffer
    }

    const text = 'a,b\n1,2\n3,4\n'
    const expected = [
        { a: '1', b: '2' },
        { a: '3', b: '4' },
    ]

    it('skips the BOM on every retry (parseAsync)', async () => {
        for (const size of [1, 2, 5, 64]) {
            expect(await Csv.parseAsync(bomBuffer(text, size))).toEqual(
                expected,
            )
        }
    })

    it('skips the BOM on every retry (streamObjectsAsync)', async () => {
        for (const size of [1, 2, 5, 64]) {
            const rows: object[] = []
            for await (const row of new Csv(
                bomBuffer(text, size),
            ).streamObjectsAsync()) {
                rows.push(row)
            }
            expect(rows).toEqual(expected)
        }
    })

    it('skips the BOM on every retry (row iterator)', async () => {
        for (const size of [1, 2, 5, 64]) {
            const rows: string[][] = []
            for await (const row of new Csv(bomBuffer(text, size))) {
                rows.push(await row.readAsync())
            }
            expect(rows).toEqual([
                ['a', 'b'],
                ['1', '2'],
                ['3', '4'],
            ])
        }
    })

    it('still keeps a BOM that is not at the start', async () => {
        async function* chunks() {
            yield encoder.encode('a,b\n')
            yield BOM
            yield encoder.encode('x,2\n')
        }
        const buffer = new ByteBuffer(chunks())
        buffer.maxBufferSize = 1
        expect(await Csv.parseAsync(buffer)).toEqual([{ a: '﻿x', b: '2' }])
    })
})
