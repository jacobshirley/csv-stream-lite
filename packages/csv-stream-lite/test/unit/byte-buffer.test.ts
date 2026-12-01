import { describe, expect, it } from 'vitest'
import { ByteBuffer } from '../../src/byte-buffer'
import { Csv } from '../../src'

/** Drains a buffer, giving up after a bounded number of reads. */
function drain(b: ByteBuffer, maxReads = 20): number {
    let reads = 0
    while (!b.eof && reads++ < maxReads) {
        b.readStream()
    }
    return reads
}

describe('ByteBuffer re-iterable inputs (#46)', () => {
    it('does not restart a Uint8Array on every readStream()', () => {
        const b = new ByteBuffer(new Uint8Array(250000))
        // After the first read the buffer is over maxBufferSize, so each
        // further read only pulls one byte.
        drain(b, 300000)
        expect(b.eof).toBe(true)
        expect(b.length).toBe(250000)
    })

    it('does not restart an array of chunks on every readStream()', () => {
        const b = new ByteBuffer(Array(5).fill('x'.repeat(50000)))
        drain(b)
        expect(b.eof).toBe(true)
        expect(b.length).toBe(250000)
    })

    it('does not restart a re-iterable source in readStreamAsync()', async () => {
        const b = new ByteBuffer(Array(5).fill('x'.repeat(50000)))
        let reads = 0
        while (!b.eof && reads++ < 20) {
            await b.readStreamAsync()
        }
        expect(b.eof).toBe(true)
        expect(b.length).toBe(250000)
    })

    it('parses a large Uint8Array CSV synchronously', () => {
        let csv = 'id,name\n'
        for (let i = 0; i < 12000; i++) csv += `${i},n${i}\n`
        const bytes = new TextEncoder().encode(csv)
        expect(bytes.length).toBeGreaterThan(100 * 1024)

        const rows = Array.from(new Csv(bytes).streamObjects())
        expect(rows.length).toBe(12000)
        expect(rows[11999]).toEqual({ id: '11999', name: 'n11999' })
    })
})

describe('ByteBuffer offset', () => {
    it('counts consumed items and moves back when a read is rewound', () => {
        const buffer = new ByteBuffer()
        buffer.feed(new Uint8Array([1, 2, 3]))
        buffer.next()
        expect(buffer.offset).toBe(1)

        const result = buffer.resetOnFail(() => {
            buffer.next()
            buffer.next()
            return buffer.next() // needs more input
        })
        expect(result).toBeUndefined()
        expect(buffer.offset).toBe(1)

        buffer.next()
        expect(buffer.offset).toBe(2)
    })
})

describe('ByteBuffer storage', () => {
    const encoder = new TextEncoder()
    const drainAll = (buffer: ByteBuffer): number[] => {
        const out: number[] = []
        while (buffer.peek() !== null) out.push(buffer.next())
        return out
    }

    it('reads strings, Uint8Arrays, number arrays and single bytes in order', () => {
        const buffer = new ByteBuffer()
        buffer.feed('ab', encoder.encode('cd'), [0x65, 0x66], 0x67)
        buffer.eof = true
        expect(String.fromCharCode(...drainAll(buffer))).toBe('abcdefg')
    })

    it('grows past its initial capacity', () => {
        const text = 'x'.repeat(5000) + 'é'.repeat(3000)
        const buffer = new ByteBuffer()
        for (let i = 0; i < text.length; i += 700)
            buffer.feed(text.slice(i, i + 700))
        buffer.eof = true
        expect(buffer.length).toBe(encoder.encode(text).length)
        expect(new TextDecoder().decode(new Uint8Array(drainAll(buffer)))).toBe(
            text,
        )
    })

    it('keeps unread bytes when compacting, in place or after a large burst', () => {
        for (const size of [300, 300_000]) {
            const bytes = Array.from({ length: size }, (_, i) => i % 256)
            const buffer = new ByteBuffer()
            buffer.maxBufferSize = 100
            buffer.feed(new Uint8Array(bytes))
            buffer.eof = true

            const consumed = Math.floor(size * 0.6)
            for (let i = 0; i < consumed; i++) buffer.next()
            expect(buffer.canCompact()).toBe(true)
            buffer.compact()

            expect(buffer.bufferIndex).toBe(0)
            expect(buffer.length).toBe(size - consumed)
            expect(drainAll(buffer)).toEqual(bytes.slice(consumed))
        }
    })

    it('does not compact while locked', () => {
        const buffer = new ByteBuffer()
        buffer.feed('abcdef')
        buffer.next()
        buffer.next()
        buffer.locked = true
        buffer.compact()
        expect(buffer.bufferIndex).toBe(2)
        expect(buffer.length).toBe(6)
    })

    it('fills up to maxBufferSize, then throws, without allowBufferToBeExceeded', () => {
        for (const input of [
            'abcdefgh',
            encoder.encode('abcdefgh'),
            [97, 98, 99, 100, 101, 102, 103, 104],
        ]) {
            const buffer = new ByteBuffer()
            buffer.maxBufferSize = 5
            buffer.allowBufferToBeExceeded = false
            expect(() => buffer.feed(input)).toThrow(
                'Buffer size exceeded maximum limit',
            )
            expect(buffer.length).toBe(5)
            buffer.eof = true
            expect(String.fromCharCode(...drainAll(buffer))).toBe('abcde')
        }
    })

    it('describes its contents in toString()', () => {
        const buffer = new ByteBuffer()
        buffer.feed('abc')
        buffer.next()
        const text = buffer.toString()
        expect(text).toContain('buffer: [97, 98, 99]')
        expect(text).toContain('as string: abc')
        expect(text).toContain('as string from bufferIndex: bc')
    })
})
