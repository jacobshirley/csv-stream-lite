import { CsvObjectShape, CsvString } from './types.js'

export interface CsvStringifyOptions<
    T extends object = object,
    O extends object = T,
> {
    /** Optional array of headers to use as the first row. Optionally, pass in a CsvObjectShape to be used as headers */
    headers?: string[] | CsvObjectShape<T>
    /** Character to separate fields (default: ',') */
    delimiter?: string
    /** Character to escape special characters (default: the quote character) */
    escapeChar?: string
    /** Character to quote fields (default: '"') */
    quoteChar?: string
    /** Newline character (default: '\n') */
    newline?: string
    /** Whether to write a UTF-8 BOM at the start of the output (default: false) */
    writeBom?: boolean
    /** Whether to always write headers, even if there are no records (default: false) */
    alwaysWriteHeaders?: boolean
    /** Optional transform function to modify each record before stringifying */
    transform?: (row: T) => O
}

const UTF_8_BOM = '\uFEFF'

/**
 * CSV stringifier class for converting JavaScript objects into CSV format.
 * Supports both synchronous and asynchronous streaming of CSV output.
 *
 * @typeParam T - The input object type
 * @typeParam O - The output object type after optional transformation (defaults to T)
 *
 * @example
 * ```typescript
 * const data = [{ name: 'Alice', age: 30 }, { name: 'Bob', age: 25 }]
 * const stringifier = new CsvStringify(data, { headers: ['name', 'age'] })
 * const csvString = stringifier.toString()
 * ```
 */
export class CsvStringify<T extends object = object, O extends object = T> {
    private values: Iterable<T> | AsyncIterable<T>
    headers?: string[]
    delimiter: string
    escapeChar: string
    quoteChar: string
    newline: string
    writeBom: boolean
    alwaysWriteHeaders: boolean
    transform?: (row: T) => O
    /** Headers in effect for the current stream (explicit, or taken from the first record) */
    private activeHeaders?: string[]

    /**
     * Creates a new CSV stringifier.
     *
     * @param values - Iterable or async iterable of objects to stringify
     * @param options - Optional configuration for CSV stringification
     */
    constructor(
        values: Iterable<T> | AsyncIterable<T>,
        options?: CsvStringifyOptions<T, O>,
    ) {
        this.values = values
        this.headers = options?.headers
            ? Array.isArray(options.headers)
                ? options.headers
                : Object.keys(options.headers)
            : undefined
        this.delimiter = options?.delimiter ?? ','
        this.quoteChar = options?.quoteChar ?? '"'
        // The escape character defaults to the quote character (doubling it)
        this.escapeChar = options?.escapeChar ?? this.quoteChar
        this.newline = options?.newline ?? '\n'
        this.writeBom = options?.writeBom ?? false
        this.alwaysWriteHeaders = options?.alwaysWriteHeaders ?? false
        this.transform = options?.transform
    }

    private formatField(field: string, singleColumn: boolean = false): string {
        // In a single-column file an empty value would be written as a blank
        // line, which parsers skip, so the record would be lost. Quote it.
        if (singleColumn && field === '') {
            return this.quoteChar + this.quoteChar
        }

        const escapeDiffers = this.escapeChar !== this.quoteChar

        const needsQuoting =
            field.includes(this.delimiter) ||
            field.includes('\n') ||
            field.includes('\r') ||
            field.includes(this.newline) ||
            field.includes(this.quoteChar) ||
            (escapeDiffers && field.includes(this.escapeChar))

        if (needsQuoting) {
            // Plain string splitting rather than a RegExp, so that quote and
            // escape characters that are special in regular expressions work.
            if (escapeDiffers) {
                // Escape the escape character itself so the value round-trips
                field = field
                    .split(this.escapeChar)
                    .join(this.escapeChar + this.escapeChar)
            }
            field = field
                .split(this.quoteChar)
                .join(this.escapeChar + this.quoteChar)
            field = this.quoteChar + field + this.quoteChar
        }

        return field
    }

    private *recordToString(record: T, firstRecord: boolean): Iterable<string> {
        let index = 0

        if (this.transform) {
            record = this.transform(record) as any
        }

        // Without explicit headers, the first record's keys define the columns
        // for every record, so values are always written under their own header.
        if (firstRecord) {
            this.activeHeaders = this.headers ?? Object.keys(record)
        }
        const headers: string[] = this.activeHeaders ?? []

        if (firstRecord) {
            // Output header row
            for (const header of headers) {
                const fieldStr = this.formatField(header, headers.length === 1)
                if (index > 0) {
                    yield this.delimiter
                }
                yield fieldStr
                index++
            }
            yield this.newline
            index = 0
        }

        for (let i = 0; i < headers.length; i++) {
            const fieldStr = this.formatField(
                String(record[headers[i] as keyof typeof record] ?? ''),
                headers.length === 1,
            )
            if (index > 0) {
                yield this.delimiter
            }
            yield fieldStr
            index++
        }
    }

    private *forceWriteHeaders(): Generator<string> {
        if (this.headers) {
            let index = 0

            for (const header of this.headers) {
                const fieldStr = this.formatField(header)
                if (index > 0) {
                    yield this.delimiter
                }
                yield fieldStr
                index++
            }
        }
    }

    /**
     * Returns a synchronous generator that yields CSV string chunks.
     *
     * @returns A generator that yields CSV strings
     * @throws {Error} If values is not iterable
     */
    *toStream(): Generator<CsvString<O>> {
        if (!(Symbol.iterator in this.values)) {
            throw new Error('Values is not iterable')
        }

        if (this.writeBom) {
            yield UTF_8_BOM
        }

        let firstRecord = true
        for (const record of this.values) {
            if (!firstRecord) {
                yield this.newline
            }
            yield* this.recordToString(record, firstRecord)
            firstRecord = false
        }

        if (firstRecord && this.alwaysWriteHeaders) {
            yield* this.forceWriteHeaders()
        }
    }

    /**
     * Returns an asynchronous generator that yields CSV string chunks.
     *
     * @returns An async generator that yields CSV strings
     */
    async *toStreamAsync(): AsyncGenerator<CsvString<O>> {
        if (this.writeBom) {
            yield UTF_8_BOM
        }

        let firstRecord = true

        for await (const record of this.values) {
            if (!firstRecord) {
                yield this.newline
            }
            yield* this.recordToString(record, firstRecord)
            firstRecord = false
        }

        if (firstRecord && this.alwaysWriteHeaders) {
            yield* this.forceWriteHeaders()
        }
    }

    /**
     * Converts all values to a single CSV string synchronously.
     *
     * @returns The complete CSV string
     */
    toString(): CsvString<O> {
        let result = ''
        for (const chunk of this) {
            result += chunk
        }
        return result
    }

    /**
     * Converts all values to a single CSV string asynchronously.
     *
     * @returns A promise that resolves to the complete CSV string
     */
    async toStringAsync(): Promise<CsvString<O>> {
        let result = ''
        for await (const chunk of this) {
            result += chunk
        }
        return result
    }

    /**
     * Makes this stringifier iterable using the synchronous stream.
     *
     * @returns A generator that yields CSV strings
     */
    [Symbol.iterator](): Generator<CsvString<O>> {
        return this.toStream()
    }

    /**
     * Makes this stringifier async iterable using the asynchronous stream.
     *
     * @returns An async generator that yields CSV strings
     */
    [Symbol.asyncIterator](): AsyncGenerator<CsvString<O>> {
        return this.toStreamAsync()
    }
}
