import { describe, expect, it } from 'vitest'
import { Csv } from '../../src/index.js'
import { byteArrayToString } from '../../src/utils.js'

const decoder = new TextDecoder('utf-8', { ignoreBOM: true })
const bytesOf = (text: string) => Array.from(new TextEncoder().encode(text))

describe('byteArrayToString', () => {
    it.each([
        ['empty', ''],
        ['ASCII', 'name 12, "quoted"'],
        ['control characters', '\u0000\u0001\t\n\u007f'],
        ['multi-byte UTF-8', 'é 日本 😀'],
        ['ASCII then UTF-8', 'abc é'],
        ['leading U+FEFF', '﻿abc'],
        ['long ASCII (several slices)', 'abcdefgh'.repeat(5000)],
        ['long UTF-8', 'é'.repeat(20000)],
    ])('matches TextDecoder for %s', (_name, text) => {
        const bytes = bytesOf(text)
        expect(byteArrayToString(bytes)).toBe(text)
        expect(byteArrayToString(bytes)).toBe(
            decoder.decode(new Uint8Array(bytes)),
        )
    })

    it('replaces invalid UTF-8 like TextDecoder', () => {
        const bytes = [0x61, 0xff, 0x62, 0xc3]
        expect(byteArrayToString(bytes)).toBe(
            decoder.decode(new Uint8Array(bytes)),
        )
    })
})

describe('decoding cells', () => {
    const rows = [
        { a: 'plain', b: 'é 日本 😀' },
        { a: '﻿kept', b: 'x'.repeat(30000) },
        { a: 'ü'.repeat(20000), b: '"quoted, with comma"' },
    ]
    const text = [...Csv.stringify(rows)].join('')

    it('round-trips ASCII, UTF-8, U+FEFF inside a cell and long cells', () => {
        expect(Csv.parse(text)).toEqual(rows)
    })

    it('does the same when reading asynchronously in small chunks', async () => {
        const bytes = new TextEncoder().encode(text)
        async function* chunks() {
            for (let i = 0; i < bytes.length; i += 7)
                yield bytes.slice(i, i + 7)
        }
        expect(await Csv.parseAsync(chunks())).toEqual(rows)
    })
})
