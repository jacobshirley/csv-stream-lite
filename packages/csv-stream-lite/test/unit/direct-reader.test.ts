import { describe, expect, it } from 'vitest'
import {
    Csv,
    CsvOptions,
    TooManyColumnsError,
    UnterminatedQuotedFieldError,
} from '../../src'
import { ByteBuffer } from '../../src/byte-buffer'

/**
 * Csv.parse(), parseAsync() and streamObjects() read rows straight from the
 * buffer instead of through a CsvRow and CsvCell per row and cell. These
 * tests check that they read exactly what the entities read: the same values
 * and the same errors, for generated input and options.
 */

/** Reads rows into objects through the entities, as streamObjects() used to */
function entityParse(text: string, options: CsvOptions<object>): string {
    try {
        const csv = new Csv(text, options)
        const results: object[] = []
        let headers: string[] | undefined
        let rowIndex = options.readHeaders === false ? 1 : 2

        for (const row of csv) {
            if (headers === undefined && options.readHeaders !== false) {
                const found: string[] = []
                // Iterating the cells keeps the row on the entity path
                for (const cell of row) found.push(cell.read())
                row.consumed = true
                headers = options.headers ?? found
                continue
            }
            headers ??= options.headers ?? []

            const obj: Record<string, unknown> = {}
            let i = 0
            try {
                for (const cell of row) {
                    if (!options.includeExtraCells && i >= headers.length) {
                        if (options.strictColumns) {
                            throw new TooManyColumnsError(
                                `Extra cells found in row ${rowIndex} but strictColumns is enabled`,
                            )
                        }
                        cell.consume()
                    } else {
                        const header =
                            i >= headers.length
                                ? `extra_cell_${i - headers.length + 1}`
                                : headers[i]
                        Object.defineProperty(obj, header, {
                            value: cell.read(),
                            writable: true,
                            enumerable: true,
                            configurable: true,
                        })
                    }
                    i++
                    if (cell.endOfLineReached) break
                }
            } catch (e) {
                if (e instanceof UnterminatedQuotedFieldError) {
                    throw new UnterminatedQuotedFieldError(
                        `${e.message} (row ${rowIndex})`,
                    )
                }
                throw e
            }
            // As readObject() does: Csv would otherwise consume() the row
            row.consumed = true
            for (; i < headers.length; i++) {
                if (options.strictColumns) {
                    throw new Error(
                        `Not enough cells in row ${rowIndex} to match headers when strictColumns is enabled`,
                    )
                }
                Object.defineProperty(obj, headers[i], {
                    value: undefined,
                    writable: true,
                    enumerable: true,
                    configurable: true,
                })
            }
            rowIndex++
            results.push(obj)
        }
        return serialise(results)
    } catch (e) {
        return describeError(e)
    }
}

const serialise = (value: unknown) =>
    JSON.stringify(value, (_key, v) => (v === undefined ? '<undefined>' : v))

/** TooFewColumnsError is compared by message: the reference throws Error */
const describeError = (e: unknown) =>
    `error: ${e instanceof Error && !e.message.startsWith('Not enough') ? e.constructor.name : ''} ${(e as Error).message}`

function directParse(text: string, options: CsvOptions<object>): string {
    try {
        return serialise(Csv.parse(text, options))
    } catch (e) {
        return describeError(e)
    }
}

async function directParseAsync(
    text: string,
    options: CsvOptions<object>,
    chunkSize: number,
): Promise<string> {
    const bytes = new TextEncoder().encode(text)
    async function* chunks() {
        for (let i = 0; i < bytes.length; i += chunkSize) {
            yield bytes.slice(i, i + chunkSize)
        }
    }
    const buffer = new ByteBuffer(chunks())
    buffer.maxBufferSize = 4
    try {
        return serialise(await Csv.parseAsync(buffer, options))
    } catch (e) {
        return describeError(e)
    }
}

/** Small fixed-seed generator, so failures reproduce */
function random(seed: number) {
    return () => {
        seed = (seed * 1103515245 + 12345) % 2147483648
        return seed / 2147483648
    }
}

const pieces = [
    ',',
    ',',
    '"',
    '"',
    '""',
    '\n',
    '\n',
    '\r\n',
    '\r',
    'a',
    'bc',
    'x y',
    ' ',
    '\t',
    ';',
    '|',
    "'",
    '\\',
    'é',
    '😀',
    '1',
    '__proto__',
    '||',
]

function generate(rand: () => number) {
    const pick = <T>(items: T[]): T => items[Math.floor(rand() * items.length)]
    let text = ''
    const count = Math.floor(rand() * 30)
    for (let i = 0; i < count; i++) text += pick(pieces)
    if (rand() < 0.05) text += 'z'.repeat(2000) + 'é'.repeat(600)

    const options: CsvOptions<object> = {}
    if (rand() < 0.3) options.separator = pick([',', ';', '|'])
    const quoting = rand()
    if (quoting < 0.15) options.quoteChar = pick(["'", '"'])
    else if (quoting < 0.3) options.escapeChar = pick(['\\', "'"])
    else if (quoting < 0.4) {
        options.quoteChar = '"'
        options.escapeChar = '\\'
    }
    if (rand() < 0.25) options.newline = pick(['\r\n', '|', ';;', '\n'])
    if (rand() < 0.2) options.trim = true
    if (rand() < 0.2) options.readHeaders = false
    if (rand() < 0.15) {
        options.headers = pick([
            ['a'],
            ['a', 'b', 'c'],
            ['x', 'x'],
            ['__proto__'],
        ])
    }
    if (rand() < 0.2) options.includeExtraCells = true
    if (rand() < 0.2) options.strictColumns = true
    return { text, options }
}

describe('direct row reader', () => {
    const rand = random(20261201)
    const cases = Array.from({ length: 1500 }, () => generate(rand))

    it('reads what the entities read (sync)', () => {
        let compared = 0
        for (const { text, options } of cases) {
            expect(
                directParse(text, options),
                `${JSON.stringify(text)} ${JSON.stringify(options)}`,
            ).toBe(entityParse(text, options))
            compared++
        }
        expect(compared).toBe(cases.length)
    })

    it('reads what the entities read (async, small chunks)', async () => {
        for (const { text, options } of cases.slice(0, 500)) {
            // Rows retried after refills must not change the result. Invalid
            // options throw before reading in both paths.
            const expected = entityParse(text, options)
            for (const chunkSize of [1, 3, 64]) {
                expect(
                    await directParseAsync(text, options, chunkSize),
                    `${JSON.stringify(text)} ${JSON.stringify(options)} chunks of ${chunkSize}`,
                ).toBe(expected)
            }
        }
    })

    it('covers values and every kind of error', () => {
        const outcomes = new Set(
            cases.map(({ text, options }) =>
                entityParse(text, options).replace(/ \(?(in )?row \d+.*/, ''),
            ),
        )
        const errors = [...outcomes].filter((o) => o.startsWith('error:'))
        expect(outcomes.size - errors.length).toBeGreaterThan(100)
        expect(errors.some((e) => e.includes('Unterminated'))).toBe(true)
        expect(errors.some((e) => e.includes('Extra cells'))).toBe(true)
        expect(errors.some((e) => e.includes('Not enough cells'))).toBe(true)
        expect(errors.some((e) => e.includes('Invalid CSV newline'))).toBe(true)
    })

    it('reads a row as strings directly unless its cells were streamed', () => {
        const rows: string[][] = []
        for (const row of new Csv('a,"b,c"\n1,2\n', { readHeaders: false })) {
            rows.push(row.read())
        }
        expect(rows).toEqual([
            ['a', 'b,c'],
            ['1', '2'],
        ])

        // A row whose cells have started streaming carries on from there
        const [row] = new Csv('a,b,c\n')
        const cells = row[Symbol.iterator]()
        expect(cells.next().value!.read()).toBe('a')
        expect(row.read()).toEqual(['b', 'c'])
    })
})
