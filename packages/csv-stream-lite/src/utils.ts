const textEncoder = new TextEncoder()
// ignoreBOM: true keeps a leading U+FEFF in the decoded string. By default
// TextDecoder strips it on every decode() call, which would silently remove
// it from the start of any cell. A BOM is removed explicitly, and only at the
// start of the input, by the parser (see `ignoreUtf8Bom`).
const textDecoder = new TextDecoder('utf-8', { ignoreBOM: true })

/**
 * Converts a string to a Uint8Array of UTF-8 encoded bytes.
 *
 * @param str - The string to convert
 * @returns A Uint8Array containing the UTF-8 encoded bytes
 */
export function stringToBytes(str: string): Uint8Array {
    return textEncoder.encode(str)
}

/**
 * Converts a Uint8Array of UTF-8 encoded bytes to a string.
 *
 * @param bytes - The Uint8Array to decode
 * @returns The decoded string
 */
export function bytesToString(bytes: Uint8Array): string {
    return textDecoder.decode(bytes)
}

/** Most bytes passed to String.fromCharCode in one call (argument limit) */
const FROM_CHAR_CODE_CHUNK = 8192

/**
 * Converts an array of UTF-8 encoded bytes to a string.
 *
 * ASCII-only input is built with String.fromCharCode, which gives the same
 * result as TextDecoder for ASCII and avoids copying the bytes into a new
 * Uint8Array for each cell; that copy dominated decoding short cells.
 * Anything else is decoded with TextDecoder, as bytesToString() does.
 *
 * @param bytes - The bytes to decode
 * @returns The decoded string
 */
export function byteArrayToString(bytes: number[]): string {
    const length = bytes.length
    for (let i = 0; i < length; i++) {
        if (bytes[i] >= 0x80) {
            return textDecoder.decode(new Uint8Array(bytes))
        }
    }

    if (length <= FROM_CHAR_CODE_CHUNK) {
        return String.fromCharCode.apply(null, bytes)
    }

    let result = ''
    for (let i = 0; i < length; i += FROM_CHAR_CODE_CHUNK) {
        result += String.fromCharCode.apply(
            null,
            bytes.slice(i, i + FROM_CHAR_CODE_CHUNK),
        )
    }
    return result
}
