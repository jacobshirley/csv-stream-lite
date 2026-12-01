import { ByteBuffer } from './byte-buffer.js'
import { DEFAULT_CHUNK_SIZE } from './defaults.js'
import {
    TooFewColumnsError,
    TooManyColumnsError,
    UnterminatedQuotedFieldError,
} from './errors.js'
import { CsvStringify, CsvStringifyOptions } from './stringify.js'
import { ByteStream, CsvObjectShape, CsvString } from './types.js'
import { byteArrayToString } from './utils.js'

const UTF_8_BOM = [0xef, 0xbb, 0xbf]

/**
 * Map of character names to their byte values for CSV parsing.
 * Contains commonly used characters in CSV syntax.
 */
const BYTE_MAP = {
    quotes: 34,
    comma: 44,
    backslash: 92,
    space: 32,
    tab: 9,
    carriageReturn: 13,
    lineFeed: 10,
}

const isLineEnd = (byte: number | null): boolean => {
    return byte === BYTE_MAP.lineFeed || byte === BYTE_MAP.carriageReturn
}

const isAscii = (str: string): boolean => {
    for (let i = 0; i < str.length; i++) {
        if (str.charCodeAt(i) > 0x7f) {
            return false
        }
    }
    return true
}

/**
 * Throws if a delimiter-style option is set but is not exactly one ASCII character.
 * Multi-character and non-ASCII values would be silently mis-parsed, because
 * the parser compares individual bytes.
 */
function validateSingleAsciiChar(name: string, value: string | undefined) {
    if (value === undefined || value === '') {
        return
    }
    if (value.length !== 1 || !isAscii(value)) {
        throw new Error(
            `Invalid CSV ${name}: ${name} option must be a single ASCII character (got ${JSON.stringify(value)}).`,
        )
    }
}

/**
 * Sets an own, enumerable property. Unlike plain assignment, this keeps a
 * column named `__proto__` instead of hitting the prototype setter.
 */
function setOwnProperty(obj: any, key: string, value: unknown): void {
    if (key === '__proto__') {
        Object.defineProperty(obj, key, {
            value,
            writable: true,
            enumerable: true,
            configurable: true,
        })
    } else {
        obj[key] = value
    }
}

/**
 * Options for configuring CSV entity parsing.
 */
export interface CsvEntityOptions {
    /** Character used to separate fields. Must be a single ASCII character. Defaults to ',' */
    separator?: string
    /** Character used to escape special characters. Must be a single ASCII character. Defaults to '"' */
    escapeChar?: string
    /** Character used to quote fields. Must be a single ASCII character. Defaults to escapeChar value */
    quoteChar?: string
    /** String used to denote new lines. Must be ASCII. Defaults to auto-detected '\r', '\n', or '\r\n' */
    newline?: string
    /** Whether to trim whitespace from fields. Defaults to false. NOTE: this option is not supported when streaming, as trimming requires buffering the entire field. */
    trim?: boolean
}

/**
 * Abstract base class for CSV entities that supports both synchronous and asynchronous parsing.
 * Provides common functionality for reading and streaming CSV data.
 *
 * @typeParam T - The type returned by read operations
 * @typeParam S - The type yielded by stream operations (defaults to T)
 */
export abstract class CsvEntity<T, S = T> {
    byteBuffer: ByteBuffer
    separator: string = ','
    escapeChar: string = '"'
    quoteChar: string = '"'
    newline?: string
    trim: boolean = false
    consumed: boolean = false

    /**
     * Creates a new CSV entity.
     *
     * @param asyncIterable - Optional byte stream or buffer to parse
     * @param options - Configuration options for parsing
     */
    constructor(
        asyncIterable?: ByteStream | ByteBuffer,
        options?: CsvEntityOptions,
    ) {
        this.byteBuffer =
            asyncIterable instanceof ByteBuffer
                ? asyncIterable
                : new ByteBuffer(asyncIterable)

        // The parser compares single bytes, so these must be one ASCII character
        validateSingleAsciiChar('separator', options?.separator)
        validateSingleAsciiChar('escapeChar', options?.escapeChar)
        validateSingleAsciiChar('quoteChar', options?.quoteChar)

        if (options?.separator) {
            this.separator = options.separator
        }
        if (options?.escapeChar) {
            this.escapeChar = options.escapeChar
        }
        if (options?.quoteChar) {
            this.quoteChar = options.quoteChar
        } else if (options?.escapeChar) {
            // Default quoteChar to escapeChar if only escapeChar is specified
            this.quoteChar = options.escapeChar
        }
        if (options?.trim !== undefined) {
            this.trim = options.trim
        }
        if (options?.newline !== undefined) {
            const newline = options.newline
            if (newline === '') {
                throw new Error(
                    'Invalid CSV newline: newline option must be a non-empty string.',
                )
            }
            if (!isAscii(newline)) {
                throw new Error(
                    'Invalid CSV newline: newline option must only contain ASCII characters.',
                )
            }
            if (newline.includes(this.separator)) {
                throw new Error(
                    'Invalid CSV newline: newline option must not contain the field separator character.',
                )
            }
            if (newline.includes(this.escapeChar)) {
                throw new Error(
                    'Invalid CSV newline: newline option must not contain the escape character.',
                )
            }
            if (newline.includes(this.quoteChar)) {
                throw new Error(
                    'Invalid CSV newline: newline option must not contain the quote character.',
                )
            }
            this.newline = newline
        }
    }

    set maxBufferSize(size: number) {
        this.byteBuffer.maxBufferSize = size
    }

    get maxBufferSize(): number {
        return this.byteBuffer.maxBufferSize
    }

    set allowBufferToBeExceeded(value: boolean) {
        this.byteBuffer.allowBufferToBeExceeded = value
    }

    get allowBufferToBeExceeded(): boolean {
        return this.byteBuffer.allowBufferToBeExceeded
    }

    protected abstract parse(): T
    protected abstract parseAsync(): Promise<T>
    protected abstract streamImpl(): Generator<S>

    /**
     * Reads and parses the entire entity synchronously.
     * Marks the entity as consumed after reading.
     *
     * @returns The parsed result of type T
     */
    read(): T {
        const res = this.parse()
        this.consumed = true
        return res
    }

    /**
     * Reads and parses the entire entity asynchronously.
     * Marks the entity as consumed after reading.
     *
     * @returns A promise that resolves to the parsed result of type T
     */
    async readAsync(): Promise<T> {
        const res = await this.parseAsync()
        this.consumed = true
        return res
    }

    /**
     * Returns a synchronous generator that yields chunks of type S.
     * Marks the entity as consumed when iteration completes.
     *
     * @returns A generator that yields values of type S
     */
    *stream(): Generator<S> {
        const res = yield* this.streamImpl()
        this.consumed = true
        return res
    }

    /**
     * Returns an asynchronous generator that yields chunks of type S.
     * Handles buffering and automatically reads more data as needed.
     *
     * @returns An async generator that yields values of type S
     */
    async *streamAsync(): AsyncGenerator<S> {
        while (true) {
            const stream = this.stream()
            let currentChunk: IteratorResult<S> | undefined = undefined

            while (true) {
                currentChunk = this.byteBuffer.resetOnFail(() => stream.next())
                if (currentChunk === undefined) {
                    break // Need more data
                }
                if (currentChunk.done) {
                    return // No more data
                }
                yield currentChunk.value
            }

            await this.byteBuffer.readStreamAsync()
        }
    }

    /**
     * Consumes the entity if it hasn't been consumed yet.
     * This ensures the buffer advances to the end of this entity.
     */
    consume(): void {
        if (!this.consumed) {
            this.read()
        }
    }

    /**
     * Asynchronously consumes the entity if it hasn't been consumed yet.
     * This ensures the buffer advances to the end of this entity.
     *
     * @returns A promise that resolves when consumption is complete
     */
    async consumeAsync(): Promise<void> {
        if (!this.consumed) {
            await this.readAsync()
        }
    }

    /**
     * Makes this entity iterable using the synchronous stream.
     *
     * @returns A generator that yields values of type S
     */
    [Symbol.iterator](): Generator<S> {
        return this.stream()
    }

    /**
     * Makes this entity async iterable using the asynchronous stream.
     *
     * @returns An async generator that yields values of type S
     */
    [Symbol.asyncIterator](): AsyncGenerator<S> {
        return this.streamAsync()
    }
}

/**
 * Represents a single CSV cell that can be read as a string or streamed in chunks.
 * Handles quoted cells and escape sequences according to CSV standards.
 */
export class CsvCell extends CsvEntity<string> {
    chunkSize: number = DEFAULT_CHUNK_SIZE
    endOfLineReached: boolean = false
    /** Whether a field separator was consumed after this cell (so another cell follows in the row) */
    separatorConsumed: boolean = false
    /** Whether this cell is allowed to be empty at end of input (it follows a separator) */
    allowEmptyAtEof: boolean = false

    /**
     * Parse state committed at each yielded chunk. The async reader restarts
     * the generator from the last yielded position after a buffer refill, so
     * it must know whether it is already inside (a quoted) cell.
     */
    private started: boolean = false
    private startedQuoted: boolean = false
    private startedHadData: boolean = false

    /**
     * Checks if the current buffer position starts with a line ending.
     * Supports both default line endings (\r, \n, \r\n) and custom newline strings.
     *
     * @returns true if at the start of a line ending, false otherwise
     */
    private isAtLineEnd(): boolean {
        if (this.newline !== undefined) {
            // Check for custom newline string
            for (let i = 0; i < this.newline.length; i++) {
                const expectedByte = this.newline.charCodeAt(i)
                const actualByte = this.byteBuffer.peek(i)
                if (actualByte === null || actualByte !== expectedByte) {
                    return false
                }
            }
            return true
        } else {
            // Default behavior: check for \r or \n
            return isLineEnd(this.byteBuffer.peek())
        }
    }

    /**
     * Consumes a line ending from the buffer.
     * Handles both default line endings (\r, \n, \r\n) and custom newline strings.
     * Should only be called after isAtLineEnd() returns true.
     */
    private consumeLineEnd(): void {
        if (this.newline !== undefined) {
            // Consume custom newline string - verify each byte matches
            for (let i = 0; i < this.newline.length; i++) {
                const expectedByte = this.newline.charCodeAt(i)
                const actualByte = this.byteBuffer.peek()
                if (actualByte === null || actualByte !== expectedByte) {
                    throw new Error(
                        'Invariant violation: consumeLineEnd called when not at line end',
                    )
                }
                this.byteBuffer.next()
            }
            this.endOfLineReached = true
        } else {
            // Default behavior: consume \r and/or \n
            while (isLineEnd(this.byteBuffer.peek())) {
                this.byteBuffer.next()
                this.endOfLineReached = true
            }
        }
    }

    /**
     * Whether the next byte is a UTF-8 continuation byte (10xxxxxx), i.e.
     * the previous byte is in the middle of a multi-byte character.
     */
    private isContinuationNext(): boolean {
        const next = this.byteBuffer.peek()
        return next !== null && (next & 0xc0) === 0x80
    }

    protected parse(): string {
        let str = ''

        for (const part of this) {
            str += part
        }

        return this.trim ? str.trim() : str
    }

    protected async parseAsync(): Promise<string> {
        let str = ''

        for await (const part of this) {
            str += part
        }

        return this.trim ? str.trim() : str
    }

    /**
     * Reads the cell value and transforms it using the provided function.
     * Special handling for Boolean transformer: converts 'true'/'false' strings to boolean.
     *
     * @typeParam T - The type to transform the cell value into
     * @param transform - Function to transform the cell string into type T
     * @returns The transformed value of type T
     */
    readAs<T>(transform: (cell: string) => T): T {
        const cellStr = this.read()

        if ((transform as any) === Boolean) {
            return (String(cellStr).toLowerCase() === 'true') as any as T
        }

        return transform(cellStr)
    }

    /**
     * Asynchronously reads the cell value and transforms it using the provided function.
     * Special handling for Boolean transformer: converts 'true'/'false' strings to boolean.
     *
     * @typeParam T - The type to transform the cell value into
     * @param transform - Function to transform the cell string into type T (can be async)
     * @returns A promise that resolves to the transformed value of type T
     */
    async readAsAsync<T>(
        transform: (cell: string) => Promise<T> | T,
    ): Promise<T> {
        const cellStr = await this.readAsync()
        if ((transform as any) === Boolean) {
            return (cellStr.toLowerCase() === 'true') as any as T
        }
        return await transform(cellStr)
    }

    protected *streamImpl(): Generator<string> {
        const separator = this.separator.charCodeAt(0)
        const escapeChar = this.escapeChar.charCodeAt(0)
        const quoteChar = this.quoteChar.charCodeAt(0)
        let chunk: number[] = []
        let hadData: boolean = this.startedHadData
        let isQuoted = this.startedQuoted

        if (!this.started) {
            const next = this.byteBuffer.peek()
            if (next === null && this.byteBuffer.eof && !this.allowEmptyAtEof) {
                throw new Error('No more data to read')
            }

            if (next === quoteChar) {
                isQuoted = true
                this.byteBuffer.expect(quoteChar) // consume opening quote
            }
        }

        while (this.byteBuffer.peek() !== null) {
            const next = this.byteBuffer.peek()
            if (isQuoted) {
                if (next === escapeChar && escapeChar === quoteChar) {
                    // Standard CSV: quote char doubles as escape char
                    const lookahead = this.byteBuffer.peek(1)
                    if (lookahead === escapeChar) {
                        // Escaped quote
                        this.byteBuffer.expect(escapeChar) // consume first quote
                        this.byteBuffer.expect(escapeChar) // consume second quote
                        chunk.push(escapeChar)
                        continue
                    } else {
                        // End of quoted section: consume the closing quote and
                        // carry on in unquoted mode, so any text before the
                        // next separator/line end stays in this same cell.
                        this.byteBuffer.expect(quoteChar)
                        isQuoted = false
                        continue
                    }
                } else if (next === quoteChar) {
                    // End of quoted section when using separate quote/escape chars
                    this.byteBuffer.expect(quoteChar)
                    isQuoted = false
                    continue
                } else if (next === escapeChar) {
                    // Handle escape character when different from quote char
                    const lookahead = this.byteBuffer.peek(1)
                    if (lookahead !== null) {
                        this.byteBuffer.expect(escapeChar) // consume escape char
                        const escapedChar = this.byteBuffer.next() // consume escaped char
                        chunk.push(escapedChar)
                        continue
                    }
                }
            } else {
                if (next === separator || this.isAtLineEnd()) {
                    break
                }
            }

            const nextByte = this.byteBuffer.next()
            chunk.push(nextByte)
            if (chunk.length >= this.chunkSize && !this.isContinuationNext()) {
                // Only cut a piece on a character boundary: decoding the bytes
                // of a multi-byte UTF-8 character in separate pieces corrupts it.
                const part = byteArrayToString(chunk)
                chunk = []
                hadData = true
                this.started = true
                this.startedQuoted = isQuoted
                this.startedHadData = true
                yield part
            }
        }

        if (isQuoted) {
            // Input ended inside a quoted cell: no closing quote was found
            if (this.byteBuffer.peek() === null) {
                throw new UnterminatedQuotedFieldError(
                    'Unterminated quoted field: end of input reached before the closing quote',
                )
            }
            this.byteBuffer.expect(quoteChar)
        }

        if (this.byteBuffer.peek() === separator) {
            this.byteBuffer.expect(separator) // consume separator
            // A separator always starts another (possibly empty) cell, even
            // when it is directly followed by a line ending or end of input.
            this.separatorConsumed = true
        } else if (this.isAtLineEnd()) {
            this.consumeLineEnd()
        }

        // The cell is complete: reset so the same instance can read the next cell
        this.started = false
        this.startedQuoted = false
        this.startedHadData = false

        if (!hadData || chunk.length > 0) yield byteArrayToString(chunk)
    }
}

/**
 * Options for reading a CSV row as an object.
 *
 * @typeParam T - The object type with headers as keys
 * @typeParam O - The output type after optional transformation (defaults to T)
 */
export interface CsvRowObjectOptions<T extends object, I = unknown> {
    /**
     * Headers for the CSV row. If a name appears more than once, the last
     * matching column wins (earlier columns with the same name are overwritten).
     */
    headers: string[]
    /** Shape definition mapping headers to type transformers, or an array of header names */
    shape?: CsvObjectShape<T>
    /** Optional row index for error messages */
    rowIndex?: number
    /** Whether to include extra cells beyond defined headers. Defaults to false */
    includeExtraCells?: boolean
    /** Whether to enforce exact column count matching headers. Defaults to false */
    strictColumns?: boolean
    /** Optional function to transform the parsed row object */
    transform?: (row: I) => T
}

/**
 * Fills in the columns a row did not have, then applies the transform and
 * shape. Shared by both ways of reading a row as an object.
 */
function finishRowObject<T extends object, I>(
    obj: any,
    cellCount: number,
    options: CsvRowObjectOptions<T, I>,
): T {
    const { headers } = options
    let { shape } = options
    const strictColumns = options.strictColumns ?? false

    for (let i = cellCount; i < headers.length; i++) {
        if (strictColumns) {
            throw new TooFewColumnsError(
                `Not enough cells${options?.rowIndex ? ` in row ${options.rowIndex}` : ''} to match headers when strictColumns is enabled`,
            )
        }
        setOwnProperty(obj, headers[i], undefined)
    }

    if (options.transform) {
        obj = options.transform(obj)
    }

    if (Array.isArray(shape)) {
        shape = shape.reduce((acc, header) => {
            acc[header as keyof T] = String as any
            return acc
        }, {} as CsvObjectShape<T>)
    }

    for (const transform in shape) {
        const transformer = shape[transform as keyof T]
        if (obj[transform] !== undefined) {
            if ((transformer as any) === Boolean) {
                obj[transform] = String(obj[transform]).toLowerCase() === 'true'
            } else {
                obj[transform] = transformer(obj[transform])
            }
        }
    }

    return obj as T
}

/**
 * Reads rows straight from the buffer, without a CsvRow or CsvCell (and
 * their generators) per row and cell. Reads exactly what the entities read:
 * the same bytes, the same values and the same errors. A read that needs more
 * input throws NoMoreTokensError, like the entities, so callers retry the
 * whole row with resetOnFail().
 */
class RowReader {
    private readonly buffer: ByteBuffer
    private readonly separator: number
    private readonly escapeChar: number
    private readonly quoteChar: number
    /** Bytes of a custom newline, or undefined for \r and \n */
    private readonly newline?: number[]
    private readonly trim: boolean
    /** Bytes of the cell being read, reused across cells */
    private bytes: number[] = []

    /** Whether the last cell ended with a separator, so another cell follows */
    separatorConsumed = false
    /** Whether the last cell ended the row */
    endOfLineReached = false

    constructor(buffer: ByteBuffer, format: CsvEntity<unknown, unknown>) {
        this.buffer = buffer
        this.separator = format.separator.charCodeAt(0)
        this.escapeChar = format.escapeChar.charCodeAt(0)
        this.quoteChar = format.quoteChar.charCodeAt(0)
        this.trim = format.trim
        if (format.newline !== undefined) {
            this.newline = Array.from(format.newline, (c) => c.charCodeAt(0))
        }
    }

    /** Same as CsvCell.isAtLineEnd() */
    private isAtLineEnd(): boolean {
        const newline = this.newline
        if (newline === undefined) {
            return isLineEnd(this.buffer.peek())
        }
        for (let i = 0; i < newline.length; i++) {
            if (this.buffer.peek(i) !== newline[i]) {
                return false
            }
        }
        return true
    }

    /** Same as CsvCell.consumeLineEnd() */
    private consumeLineEnd(): void {
        const newline = this.newline
        if (newline !== undefined) {
            for (let i = 0; i < newline.length; i++) {
                if (this.buffer.peek() !== newline[i]) {
                    throw new Error(
                        'Invariant violation: consumeLineEnd called when not at line end',
                    )
                }
                this.buffer.next()
            }
            this.endOfLineReached = true
        } else {
            while (isLineEnd(this.buffer.peek())) {
                this.buffer.next()
                this.endOfLineReached = true
            }
        }
    }

    /**
     * Reads one cell, like CsvCell.read(). Returns undefined without decoding
     * when `keep` is false, for cells that are read only to skip them.
     */
    readCell(
        allowEmptyAtEof: boolean,
        keep: boolean = true,
    ): string | undefined {
        const buffer = this.buffer
        const separator = this.separator
        const escapeChar = this.escapeChar
        const quoteChar = this.quoteChar
        const bytes = this.bytes
        bytes.length = 0
        this.separatorConsumed = false
        this.endOfLineReached = false

        let isQuoted = false
        const first = buffer.peek()
        if (first === null && buffer.eof && !allowEmptyAtEof) {
            throw new Error('No more data to read')
        }
        if (first === quoteChar) {
            isQuoted = true
            buffer.next() // opening quote
        }

        let next: number | null
        while ((next = buffer.peek()) !== null) {
            if (isQuoted) {
                if (next === escapeChar && escapeChar === quoteChar) {
                    if (buffer.peek(1) === escapeChar) {
                        // Escaped quote
                        buffer.next()
                        buffer.next()
                        bytes.push(escapeChar)
                    } else {
                        // Closing quote: carry on unquoted in the same cell
                        buffer.next()
                        isQuoted = false
                    }
                    continue
                } else if (next === quoteChar) {
                    buffer.next()
                    isQuoted = false
                    continue
                } else if (next === escapeChar) {
                    if (buffer.peek(1) !== null) {
                        buffer.next() // escape char
                        bytes.push(buffer.next())
                        continue
                    }
                }
            } else if (next === separator || this.isAtLineEnd()) {
                break
            }

            bytes.push(buffer.next())
        }

        if (isQuoted) {
            // The loop only ends in a quoted cell at the end of the input
            throw new UnterminatedQuotedFieldError(
                'Unterminated quoted field: end of input reached before the closing quote',
            )
        }

        if (buffer.peek() === separator) {
            buffer.next()
            this.separatorConsumed = true
        } else if (this.isAtLineEnd()) {
            this.consumeLineEnd()
        }

        if (!keep) {
            return undefined
        }
        const str = byteArrayToString(bytes)
        return this.trim ? str.trim() : str
    }

    /** Reads one row as strings, like CsvRow.read() */
    readRow(): string[] {
        const cells: string[] = []
        let pendingCell = false
        while (pendingCell || this.buffer.peek() !== null) {
            cells.push(this.readCell(pendingCell)!)
            pendingCell = this.separatorConsumed
            if (this.endOfLineReached) {
                break
            }
        }
        return cells
    }

    /** Reads one row as an object, like CsvRow.readObject() */
    readObject<T extends object, I>(options: CsvRowObjectOptions<T, I>): T {
        const { headers } = options
        const includeExtraCells = options.includeExtraCells ?? false
        const strictColumns = options.strictColumns ?? false
        const obj: any = {}

        let i = 0
        let pendingCell = false
        try {
            while (pendingCell || this.buffer.peek() !== null) {
                if (!includeExtraCells && i >= headers.length) {
                    if (strictColumns) {
                        throw new TooManyColumnsError(
                            `Extra cells found${options?.rowIndex ? ` in row ${options.rowIndex}` : ''} but strictColumns is enabled`,
                        )
                    }
                    this.readCell(pendingCell, false)
                } else {
                    const header =
                        i >= headers.length
                            ? `extra_cell_${i - headers.length + 1}`
                            : headers[i]
                    setOwnProperty(obj, header, this.readCell(pendingCell))
                }

                i++
                pendingCell = this.separatorConsumed
                if (this.endOfLineReached) {
                    break
                }
            }
        } catch (e) {
            if (
                e instanceof UnterminatedQuotedFieldError &&
                options.rowIndex !== undefined
            ) {
                throw new UnterminatedQuotedFieldError(
                    `${e.message} (row ${options.rowIndex})`,
                )
            }
            throw e
        }

        return finishRowObject(obj, i, options)
    }
}

/**
 * Represents a single CSV row that can be read as an array of strings or streamed as individual cells.
 * Can also be parsed into an object using a shape definition.
 *
 * @typeParam T - The object type when reading as an object
 * @typeParam O - The output type after optional transformation (defaults to T)
 */
export class CsvRow<T extends object = object, I = unknown> extends CsvEntity<
    string[],
    CsvCell
> {
    protected parse(): string[] {
        if (!this.started) {
            return new RowReader(this.byteBuffer, this).readRow()
        }
        const cells: string[] = []
        for (const cell of this) {
            cells.push(cell.read())
        }
        return cells
    }

    protected async parseAsync(): Promise<string[]> {
        const cells: string[] = []
        for await (const cell of this) {
            cells.push(await cell.readAsync())
        }
        return cells
    }

    /** True when the previous cell ended with a separator, so another cell must follow */
    private pendingCell: boolean = false

    /** Whether cells have been streamed, so the row must carry on that way */
    private started: boolean = false

    protected *streamImpl(): Generator<CsvCell> {
        this.started = true
        while (this.pendingCell || this.byteBuffer.peek() !== null) {
            const cell = new CsvCell(this.byteBuffer, this)
            cell.allowEmptyAtEof = this.pendingCell

            yield cell

            cell.consume() // Advance the buffer

            this.pendingCell = cell.separatorConsumed

            if (cell.endOfLineReached) {
                break
            }
        }
    }

    /**
     * Reads the row as an object using the provided shape definition.
     * Handles column count validation and extra cells based on options.
     *
     * @param options - Configuration for reading the row as an object
     * @returns The parsed object of type O
     * @throws {TooManyColumnsError} If strictColumns is true and extra cells are found
     * @throws {TooFewColumnsError} If strictColumns is true and cells are missing
     */
    readObject(options: CsvRowObjectOptions<T, I>): T {
        if (!this.started) {
            const obj = new RowReader(this.byteBuffer, this).readObject(options)
            this.consumed = true
            return obj
        }

        const { headers } = options
        const obj: any = {}

        let i = 0
        const includeExtraCells = options?.includeExtraCells ?? false
        const strictColumns = options?.strictColumns ?? false

        try {
            for (const cell of this) {
                if (!includeExtraCells && i >= headers.length) {
                    if (strictColumns) {
                        throw new TooManyColumnsError(
                            `Extra cells found${options?.rowIndex ? ` in row ${options.rowIndex}` : ''} but strictColumns is enabled`,
                        )
                    }
                    cell.consume()
                } else {
                    const header =
                        i >= headers.length
                            ? `extra_cell_${i - headers.length + 1}`
                            : headers[i]

                    setOwnProperty(obj, header, cell.read())
                }

                i++

                if (cell.endOfLineReached) {
                    break
                }
            }
        } catch (e) {
            if (
                e instanceof UnterminatedQuotedFieldError &&
                options.rowIndex !== undefined
            ) {
                throw new UnterminatedQuotedFieldError(
                    `${e.message} (row ${options.rowIndex})`,
                )
            }
            throw e
        }

        const result = finishRowObject(obj, i, options)
        this.consumed = true
        return result
    }

    /**
     * Asynchronously reads the row as an object using the provided shape definition.
     * Automatically handles buffer refills as needed.
     *
     * @param options - Configuration for reading the row as an object
     * @returns A promise that resolves to the parsed object of type O
     */
    async readObjectAsync(options: CsvRowObjectOptions<T, I>): Promise<T> {
        while (true) {
            const value = this.byteBuffer.resetOnFail(() => {
                return this.readObject(options)
            })

            if (value !== undefined) {
                return value
            }

            await this.byteBuffer.readStreamAsync()
        }
    }
}

/**
 * Main CSV parser class for parsing complete CSV documents.
 * Supports reading headers, streaming rows, and converting rows to objects.
 *
 * @typeParam T - The object type for each row when reading as objects
 * @typeParam O - The output type after optional transformation (defaults to T)
 *
 * @example
 * ```typescript
 * // Parse CSV with headers
 * const csv = new Csv(fileStream)
 * for await (const row of csv.streamObjectsAsync()) {
 *   console.log(row)
 * }
 * ```
 */
/**
 * Options for configuring a {@link Csv} parser.
 *
 * @typeParam T - The object type for each row when reading as objects
 * @typeParam I - The intermediate row type before transformation
 */
export interface CsvOptions<
    T extends object,
    I = unknown,
> extends CsvEntityOptions {
    /** Whether to include extra cells beyond defined headers. Defaults to false */
    includeExtraCells?: boolean
    /** Whether to skip a leading UTF-8 BOM if present. Defaults to true */
    ignoreUtf8Bom?: boolean
    /** Whether to treat the first row as a header row. Defaults to true */
    readHeaders?: boolean
    /** Explicit headers to use instead of reading them from the first row */
    headers?: string[]
    /** Shape definition mapping headers to type transformers */
    shape?: CsvObjectShape<T>
    /** Whether to enforce exact column count matching headers. Defaults to false */
    strictColumns?: boolean
    /** Optional function to transform each parsed row */
    transform?: (row: I) => T
}

export class Csv<T extends object, I = unknown> extends CsvEntity<
    T[],
    CsvRow<T, I>
> {
    includeExtraCells: boolean = false
    ignoreUtf8Bom: boolean = true
    headers?: string[]
    shape?: CsvObjectShape<T>
    readHeaders: boolean = true
    strictColumns: boolean = false
    transform?: (row: I) => T
    /** Headers resolved from the first row (or options); set once by streamObjects() */
    private resolvedHeaders?: string[]
    private nextRowIndex: number = 1

    /**
     * Creates a new CSV parser.
     *
     * @param asyncIterable - Optional byte stream or buffer containing CSV data
     * @param options - Configuration options for CSV parsing
     * @throws {Error} If both headers and shape options are specified
     */
    constructor(
        asyncIterable?: ByteStream<T> | ByteBuffer,
        options?: CsvOptions<T, I>,
    ) {
        super(asyncIterable, options)

        if (options?.includeExtraCells) {
            this.includeExtraCells = options.includeExtraCells
        }

        if (options?.ignoreUtf8Bom !== undefined) {
            this.ignoreUtf8Bom = options.ignoreUtf8Bom
        }

        if (options?.headers) {
            this.headers = options.headers
        }

        if (options?.readHeaders !== undefined) {
            this.readHeaders = options.readHeaders
        }

        if (options?.strictColumns !== undefined) {
            this.strictColumns = options.strictColumns
        }

        if (options?.shape && this.headers) {
            throw new Error('Cannot specify both headers and shape options')
        }

        this.shape = options?.shape
        this.transform = options?.transform
    }

    /**
     * Static helper to create a {@link Csv} instance for streaming usage.
     * Equivalent to calling `new Csv(...)` directly.
     *
     * @typeParam T - The object type for each row when reading as objects
     * @typeParam I - The intermediate row type before transformation
     * @param asyncIterable - Optional byte stream or buffer containing CSV data
     * @param options - Configuration options for CSV parsing
     * @returns A new {@link Csv} instance
     *
     * @example
     * ```typescript
     * for await (const row of Csv.stream(fileStream).streamObjectsAsync()) {
     *   console.log(row)
     * }
     * ```
     */
    static stream<T extends object, I = unknown>(
        asyncIterable?: ByteStream<T> | ByteBuffer,
        options?: CsvOptions<T, I>,
    ): Csv<T, I> {
        return new Csv(asyncIterable, options)
    }

    /**
     * Static helper to parse a complete CSV string (or byte stream) into an
     * array of typed objects in one call.
     *
     * @typeParam T - The object type for each row
     * @typeParam I - The intermediate row type before transformation
     * @param asyncIterable - The CSV data to parse
     * @param options - Configuration options for CSV parsing
     * @returns An array of parsed objects of type T
     *
     * @example
     * ```typescript
     * const rows = Csv.parse<{ name: string; age: number }>(csvString, {
     *   shape: { name: String, age: Number },
     * })
     * ```
     */
    static parse<T extends object, I = unknown>(
        asyncIterable?: ByteStream<T> | ByteBuffer,
        options?: CsvOptions<T, I>,
    ): T[] {
        return Csv.stream(asyncIterable, options).read()
    }

    /**
     * Async counterpart to {@link Csv.stream}. Provided for API symmetry with
     * {@link Csv.parseAsync}; since constructing a {@link Csv} instance is
     * synchronous, this simply returns the new instance directly (not wrapped
     * in a Promise) so it can be used the same way as {@link Csv.stream}.
     *
     * @typeParam T - The object type for each row when reading as objects
     * @typeParam I - The intermediate row type before transformation
     * @param asyncIterable - Optional byte stream or buffer containing CSV data
     * @param options - Configuration options for CSV parsing
     * @returns A new {@link Csv} instance
     *
     * @example
     * ```typescript
     * for await (const row of Csv.streamAsync(fileStream).streamObjectsAsync()) {
     *   console.log(row)
     * }
     * ```
     */
    static streamAsync<T extends object, I = unknown>(
        asyncIterable?: ByteStream<T> | ByteBuffer,
        options?: CsvOptions<T, I>,
    ): Csv<T, I> {
        return new Csv(asyncIterable, options)
    }

    /**
     * Async counterpart to {@link Csv.parse}. Parses a complete CSV string
     * (or byte stream) into an array of typed objects, awaiting data as it
     * arrives.
     *
     * @typeParam T - The object type for each row
     * @typeParam I - The intermediate row type before transformation
     * @param asyncIterable - The CSV data to parse
     * @param options - Configuration options for CSV parsing
     * @returns A promise that resolves to an array of parsed objects of type T
     *
     * @example
     * ```typescript
     * const rows = await Csv.parseAsync<{ name: string; age: number }>(fileStream, {
     *   shape: { name: String, age: Number },
     * })
     * ```
     */
    static async parseAsync<T extends object, I = unknown>(
        asyncIterable?: ByteStream<T> | ByteBuffer,
        options?: CsvOptions<T, I>,
    ): Promise<T[]> {
        return Csv.stream(asyncIterable, options).readAsync()
    }

    /** Whether the start-of-input BOM check has been done (streamImpl restarts after async refills) */
    /**
     * Input offset where this Csv started reading, the only place a BOM is
     * meaningful. A position rather than a "checked" flag: reads that need
     * more input rewind the buffer, possibly back over a BOM already skipped,
     * and the retry must skip it again.
     */
    private bomOffset?: number

    private readBom(): void {
        this.bomOffset ??= this.byteBuffer.offset

        if (this.byteBuffer.offset !== this.bomOffset) {
            return
        }

        // Skip UTF-8 BOM if present
        while (
            this.ignoreUtf8Bom &&
            this.byteBuffer.peek() === UTF_8_BOM[0] &&
            this.byteBuffer.peek(1) === UTF_8_BOM[1] &&
            this.byteBuffer.peek(2) === UTF_8_BOM[2]
        ) {
            this.byteBuffer.next()
            this.byteBuffer.next()
            this.byteBuffer.next()
        }
    }

    protected parse(): T[] {
        return Array.from(this.streamObjects())
    }

    protected async parseAsync(): Promise<T[]> {
        const results: T[] = []
        for await (const obj of this.streamObjectsAsync()) {
            results.push(obj)
        }
        return results
    }

    protected *streamImpl(): Generator<CsvRow<T>> {
        // Skip UTF-8 BOM if present
        this.readBom()

        while (this.byteBuffer.peek() !== null) {
            const row = new CsvRow<T>(this.byteBuffer, this)
            yield row
            row.consume() // Advance the buffer
        }

        this.consumed = true
    }

    /**
     * Synchronously streams CSV rows as objects.
     * Reads headers from the first row if readHeaders is true.
     *
     * @returns A generator that yields parsed objects of type O
     *
     * @example
     * ```typescript
     * const csv = new Csv(csvString)
     * for (const row of csv.streamObjects()) {
     *   console.log(row)
     * }
     * ```
     */
    *streamObjects(): Generator<T> {
        // Rows are read straight from the buffer, without a CsvRow and
        // CsvCell per row and cell: see RowReader
        const reader = new RowReader(this.byteBuffer, this)
        this.readBom()

        // Headers are resolved once per Csv instance: streamObjectsAsync()
        // restarts this generator after every buffer refill, and must not
        // read another header row (or reset the row index) each time.
        let headers = this.resolvedHeaders
        let rowIndex = this.nextRowIndex

        if (headers === undefined) {
            headers = this.headers ?? []

            if (this.readHeaders) {
                if (this.byteBuffer.peek() === null) {
                    this.consumed = true
                    return // No data
                }
                const foundHeaders = reader.readRow()

                if (headers.length === 0) {
                    headers = foundHeaders
                }
            }

            rowIndex = this.readHeaders ? 2 : 1
        }

        const options: CsvRowObjectOptions<T, I> = {
            headers,
            shape: this.shape,
            includeExtraCells: this.includeExtraCells,
            strictColumns: this.strictColumns,
            rowIndex,
            transform: this.transform,
        }

        while (true) {
            if (this.byteBuffer.peek() === null) {
                this.resolvedHeaders = headers
                this.nextRowIndex = rowIndex
                this.consumed = true
                return // No more data
            }

            options.rowIndex = rowIndex
            const obj = reader.readObject(options)
            rowIndex++

            // Only record progress once the row has been read. If it needs
            // more input, streamObjectsAsync() rewinds the buffer to where
            // this step started (before the header row on the first step),
            // so recording it earlier would make the retry read the header
            // row as data.
            this.resolvedHeaders = headers
            this.nextRowIndex = rowIndex

            yield obj
        }
    }

    /**
     * Asynchronously streams CSV rows as objects.
     * Automatically handles buffer refills as needed.
     *
     * @returns An async generator that yields parsed objects of type O
     *
     * @example
     * ```typescript
     * const csv = new Csv(fileStream)
     * for await (const row of csv.streamObjectsAsync()) {
     *   console.log(row)
     * }
     * ```
     */
    async *streamObjectsAsync(): AsyncGenerator<T> {
        while (true) {
            const stream = this.streamObjects()
            let currentRow: IteratorResult<T> | undefined = undefined

            while (true) {
                currentRow = this.byteBuffer.resetOnFail(() => stream.next())
                if (currentRow === undefined) {
                    break // Need more data
                }
                if (currentRow.done) {
                    return // No more data
                }
                yield currentRow.value
            }

            await this.byteBuffer.readStreamAsync()
        }
    }

    /**
     * Static method to stringify an array of objects into CSV format.
     * Returns a synchronous generator that yields CSV string chunks.
     *
     * @typeParam T - The input object type
     * @typeParam O - The output object type after optional transformation (defaults to T)
     * @param values - Array of objects to convert to CSV
     * @param options - Optional configuration for CSV stringification
     * @returns A generator that yields CSV string chunks
     *
     * @example
     * ```typescript
     * const data = [{ name: 'Alice', age: 30 }, { name: 'Bob', age: 25 }]
     * for (const chunk of Csv.stringify(data, { headers: ['name', 'age'] })) {
     *   process.stdout.write(chunk)
     * }
     * ```
     */
    static stringify<T extends object, O extends object = T>(
        values: T[],
        options?: CsvStringifyOptions<T, T extends O ? T : O>,
    ): Generator<CsvString<T extends O ? T : O>> {
        return new CsvStringify(values, options).toStream()
    }

    /**
     * Static method to stringify an array of objects into CSV format asynchronously.
     * Returns an asynchronous generator that yields CSV string chunks.
     *
     * @typeParam T - The input object type
     * @typeParam O - The output object type after optional transformation (defaults to T)
     * @param values - Array of objects to convert to CSV
     * @param options - Optional configuration for CSV stringification
     * @returns An async generator that yields CSV string chunks
     *
     * @example
     * ```typescript
     * const data = [{ name: 'Alice', age: 30 }, { name: 'Bob', age: 25 }]
     * for await (const chunk of Csv.stringifyAsync(data)) {
     *   process.stdout.write(chunk)
     * }
     * ```
     */
    static stringifyAsync<T extends object, O extends object = T>(
        values: T[],
        options?: CsvStringifyOptions<T, T extends O ? T : O>,
    ): AsyncGenerator<CsvString<T extends O ? T : O>> {
        return new CsvStringify(values, options).toStreamAsync()
    }

    /**
     * Static method to create a CsvStringify instance for advanced usage.
     *
     * @typeParam T - The input object type
     * @typeParam O - The output object type after optional transformation (defaults to T)
     * @param values - Array of objects to convert to CSV
     * @param options - Optional configuration for CSV stringification
     * @returns A CsvStringify instance
     */
    static stringifier<T extends object, O extends object = T>(
        values: T[],
        options?: CsvStringifyOptions<T, T extends O ? T : O>,
    ): CsvStringify<T, T extends O ? T : O> {
        return new CsvStringify(values, options)
    }
}
